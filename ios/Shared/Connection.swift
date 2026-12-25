import Foundation
import Network

/// PROTOTYPE M7.1. Observes the connection, so the log shows whether Tailscale was asleep.
enum Connection {
    /// Which VPN has an address right now. Tailscale uses 100.64.0.0/10; other tunnels (such as
    /// LocalDevVPN for SideStore) use different ones. Only tunnel interfaces count, because mobile
    /// networks use the same range on their own interface.
    static func vpn() -> String {
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0 else { return Texts.unknown }
        defer { freeifaddrs(list) }
        var other = false
        var next = list
        while let item = next {
            next = item.pointee.ifa_next
            guard let address = item.pointee.ifa_addr, address.pointee.sa_family == UInt8(AF_INET) else { continue }
            let name = String(cString: item.pointee.ifa_name)
            guard name.hasPrefix("utun") || name.hasPrefix("ipsec") || name.hasPrefix("ppp") else { continue }
            let ip = address.withMemoryRebound(to: sockaddr_in.self, capacity: 1) {
                UInt32(bigEndian: $0.pointee.sin_addr.s_addr)
            }
            if ip & 0xFFC0_0000 == 0x6440_0000 { return Texts.tailscale }
            other = true
        }
        return other ? Texts.otherVPN : Texts.noVPN
    }

    /// The widget must never wake Tailscale: VPN On Demand would connect it, and it stays on afterwards
    /// (user, 25.12.2026). Any request to a tailnet name does that, a DNS lookup included, so this looks
    /// only at the interfaces. Other servers (the test server) need no VPN.
    static func isOpen(to host: String?) -> Bool {
        guard let host, host.hasSuffix(".ts.net") else { return true }
        return vpn() == Texts.tailscale
    }

    static func network() async -> String {
        // The monitor reports the current path first; that one answer is enough.
        let monitor = NWPathMonitor()
        let paths = AsyncStream<NWPath> { stream in
            monitor.pathUpdateHandler = { stream.yield($0) }
            stream.onTermination = { _ in monitor.cancel() }
            monitor.start(queue: DispatchQueue(label: "taskroom.path"))
        }
        guard let path = await paths.first(where: { _ in true }) else { return Texts.unknown }
        let kind = path.usesInterfaceType(.wifi) ? "Wi-Fi" : path.usesInterfaceType(.cellular) ? "Cellular" : "network"
        var notes: [String] = []
        switch path.status {
        case .satisfied: break
        // iOS says: no way there yet, but a connection (such as VPN On Demand) could open one.
        case .requiresConnection: notes.append("needs connection")
        default: notes.append(reason(path.unsatisfiedReason))
        }
        if path.isConstrained { notes.append("low data") }
        return notes.isEmpty ? kind : "\(kind) (\(notes.joined(separator: ", ")))"
    }

    private static func reason(_ reason: NWPath.UnsatisfiedReason) -> String {
        switch reason {
        case .cellularDenied: return "offline, mobile data off for app"
        case .wifiDenied: return "offline, Wi-Fi off for app"
        case .localNetworkDenied: return "offline, local network denied"
        case .notAvailable: return "offline"
        default: return "offline, other reason"
        }
    }

    /// The exact reason behind a failed request, without addresses.
    static func explain(_ error: URLError) -> String {
        var parts = ["code \(error.code.rawValue)"]
        switch error.networkUnavailableReason {
        case .cellular: parts.append("mobile data not allowed")
        case .constrained: parts.append("low data mode")
        case .expensive: parts.append("expensive network not allowed")
        default: break
        }
        var next = error.userInfo[NSUnderlyingErrorKey] as? NSError
        while let inner = next {
            let stream = inner.userInfo["_kCFStreamErrorCodeKey"].map { "/\($0)" } ?? ""
            parts.append("\(inner.domain.replacingOccurrences(of: "kCFErrorDomain", with: "")) \(inner.code)\(stream)")
            next = inner.userInfo[NSUnderlyingErrorKey] as? NSError
        }
        return parts.joined(separator: ", ")
    }

    /// What the name of the server leads to: tells a missing DNS answer from a missing VPN.
    static func lookUp(_ host: String) async -> String {
        await withCheckedContinuation { continuation in
            let answer = OneAnswer(continuation)
            DispatchQueue.global().async { answer.give(resolve(host)) }
            DispatchQueue.global().asyncAfter(deadline: .now() + 3) { answer.give("name: no answer") }
        }
    }

    private static func resolve(_ host: String) -> String {
        var hints = addrinfo()
        hints.ai_family = AF_INET
        hints.ai_socktype = SOCK_STREAM
        var list: UnsafeMutablePointer<addrinfo>?
        let code = getaddrinfo(host, nil, &hints, &list)
        guard code == 0, let address = list?.pointee.ai_addr else { return "name: error \(code)" }
        defer { freeaddrinfo(list) }
        let ip = address.withMemoryRebound(to: sockaddr_in.self, capacity: 1) {
            UInt32(bigEndian: $0.pointee.sin_addr.s_addr)
        }
        return ip & 0xFFC0_0000 == 0x6440_0000 ? "name: tailnet address" : "name: other address"
    }

    /// Lets the first of two answers win.
    private final class OneAnswer: @unchecked Sendable {
        private let lock = NSLock()
        private var continuation: CheckedContinuation<String, Never>?

        init(_ continuation: CheckedContinuation<String, Never>) { self.continuation = continuation }

        func give(_ value: String) {
            lock.lock()
            let waiting = continuation
            continuation = nil
            lock.unlock()
            waiting?.resume(returning: value)
        }
    }
}
