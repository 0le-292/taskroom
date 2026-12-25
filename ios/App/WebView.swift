import SwiftUI
import WebKit
import WidgetKit

/// PROTOTYPE M7.1: shows Taskroom and hands its session to the widget.
@MainActor
final class WebModel: NSObject, ObservableObject {
    @Published private(set) var unreachable = false

    let view: WKWebView
    private var target = TaskroomAPI.baseURL
    private var silentRetries = 0
    /// Set while a load runs; becomes one line in the log.
    private var started: (date: Date, vpn: String)?

    /// Reports the stored session whenever it changes: sign in, renewal and sign out.
    private static let sessionScript = """
    (() => {
      let last;
      const send = () => {
        const value = localStorage.getItem('pocketbase_auth') || '';
        if (value === last) return;
        last = value;
        window.webkit.messageHandlers.session.postMessage(value);
      };
      send();
      setInterval(send, 1000);
    })();
    """

    override init() {
        let configuration = WKWebViewConfiguration()
        // Persistent storage: the session survives a restart.
        configuration.websiteDataStore = .default()
        // An own world keeps the page from calling the handler itself.
        let world = WKContentWorld.world(name: "taskroom")
        configuration.userContentController.addUserScript(WKUserScript(
            source: Self.sessionScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: world))
        view = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        configuration.userContentController.add(self, contentWorld: world, name: "session")
        view.navigationDelegate = self
        view.uiDelegate = self
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.allowsBackForwardNavigationGestures = true
        reload()
    }

    func open(_ link: DeepLink) {
        guard case .task(let id) = link else { return }
        target = TaskroomAPI.baseURL.appendingPathComponent("tasks/\(id)")
        reload()
    }

    func reload() {
        silentRetries = 0
        started = (.now, Connection.vpn())
        load()
    }

    private func log(_ result: String) {
        guard let started else { return }
        self.started = nil
        Task {
            let network = await Connection.network()
            SharedStore.append(AppStart(
                date: started.date, result: result, seconds: Date().timeIntervalSince(started.date),
                network: network, vpnBefore: started.vpn, vpnAfter: Connection.vpn()))
        }
    }

    private func load() {
        unreachable = false
        view.load(URLRequest(url: target, timeoutInterval: 10))
    }

    private func isTaskroom(_ url: URL?) -> Bool {
        url?.scheme == TaskroomAPI.baseURL.scheme && url?.host() == TaskroomAPI.baseURL.host()
            && url?.port == TaskroomAPI.baseURL.port
    }
}

extension WebModel: WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == TaskroomAPI.baseURL.host(),
              let text = message.body as? String else { return }
        let session = text.data(using: .utf8).flatMap { try? JSONDecoder().decode(Session.self, from: $0) }
        guard session != SharedStore.loadSession() else { return }
        SharedStore.save(session)
        if session == nil { SharedStore.lastState = nil }
        WidgetCenter.shared.reloadAllTimelines()
    }
}

extension WebModel: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        target = TaskroomAPI.baseURL
        log(Texts.ok)
        // Taskroom has just answered, so the connection is up: the best moment for the widget.
        WidgetCenter.shared.reloadAllTimelines()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // Replaced by a newer load, or handed to the browser (WebKit 102): no failure.
        let code = (error as NSError).code
        guard code != NSURLErrorCancelled, code != 102 else { return }
        // VPN On Demand may only wake up through the first request.
        if silentRetries < 2 {
            silentRetries += 1
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.load() }
        } else {
            unreachable = true
            log((error as? URLError).map(Connection.explain) ?? "error \(code)")
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { reload() }

    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if isTaskroom(action.request.url) || action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
            return
        }
        // Links in a note open in the browser, not inside the shell.
        decisionHandler(.cancel)
        openOutside(action.request.url)
    }

    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for action: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        openOutside(action.request.url)
        return nil
    }

    private func openOutside(_ url: URL?) {
        guard let url, ["https", "http"].contains(url.scheme) else { return }
        UIApplication.shared.open(url)
    }
}

struct WebView: UIViewRepresentable {
    let model: WebModel
    func makeUIView(context: Context) -> WKWebView { model.view }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
