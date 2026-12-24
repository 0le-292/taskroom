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

    static func network() async -> String {
        let monitor = NWPathMonitor()
        defer { monitor.cancel() }
        let path = await withCheckedContinuation { (continuation: CheckedContinuation<NWPath, Never>) in
            var answered = false
            monitor.pathUpdateHandler = { path in
                guard !answered else { return }
                answered = true
                continuation.resume(returning: path)
            }
            monitor.start(queue: DispatchQueue(label: "taskroom.path"))
        }
        if path.status == .unsatisfied { return "offline" }
        if path.usesInterfaceType(.wifi) { return "Wi-Fi" }
        if path.usesInterfaceType(.cellular) { return "Cellular" }
        return "network"
    }
}
