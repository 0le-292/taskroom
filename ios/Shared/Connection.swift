import Foundation

enum Connection {
    /// Whether a request to this server would leave Tailscale alone. The widget must never switch it on: VPN On
    /// Demand would connect it, and it stays on afterwards (user, 25.12.2026). Any request to a tailnet name does
    /// that, a DNS lookup included, so this looks only at the interfaces. Other servers (the test server) need no
    /// VPN.
    static func isOpen(to host: String?) -> Bool {
        guard let host, host.hasSuffix(".ts.net") else { return true }
        return isTailscaleOn()
    }

    /// Tailscale uses 100.64.0.0/10; other tunnels, such as LocalDevVPN for SideStore, use different addresses.
    /// Only tunnel interfaces count, because mobile networks use the same range on their own interface.
    private static func isTailscaleOn() -> Bool {
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0 else { return false }
        defer { freeifaddrs(list) }
        var next = list
        while let item = next {
            next = item.pointee.ifa_next
            guard let address = item.pointee.ifa_addr, address.pointee.sa_family == UInt8(AF_INET) else { continue }
            let name = String(cString: item.pointee.ifa_name)
            guard name.hasPrefix("utun") || name.hasPrefix("ipsec") else { continue }
            let ip = address.withMemoryRebound(to: sockaddr_in.self, capacity: 1) {
                UInt32(bigEndian: $0.pointee.sin_addr.s_addr)
            }
            if ip & 0xFFC0_0000 == 0x6440_0000 { return true }
        }
        return false
    }
}
