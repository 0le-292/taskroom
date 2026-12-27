import SwiftUI
import WebKit
import WidgetKit

/// Shows Taskroom and hands its session to the widget. Everything that depends on what is going on inside
/// Taskroom is decided there (`web/src/app/iphoneApp.ts`).
@MainActor
final class WebModel: NSObject, ObservableObject {
    enum State { case loading, ready, unreachable }

    @Published private(set) var state = State.loading
    /// A load or a check is running.
    @Published private(set) var busy = false

    let view: WKWebView
    /// The address still to be loaded; `nil` once a page stands. Not `nil` and not `busy`: iOS ended the page in the
    /// background, and it has to be loaded on coming back.
    private var target: URL? = TaskroomAPI.baseURL
    private var silentRetries = 0
    /// Counts loads and checks, so that a late answer or a delayed retry never disturbs a newer one.
    private var attempts = 0

    /// Reports the stored session whenever it changes: sign in, renewal and sign out. After coming back once more,
    /// because the widget may have dropped it in the meantime.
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
      document.addEventListener('visibilitychange', () => { last = undefined; });
    })();
    """

    /// A long press on a task would otherwise offer Safari's "Open Link" and "Share", or select its title. Links in
    /// a note keep both.
    private static let noLinkMenuScript = """
    (() => {
      const style = document.createElement('style');
      style.textContent = 'a[href^="/"] { -webkit-touch-callout: none; -webkit-user-select: none; }';
      document.head.append(style);
    })();
    """

    override init() {
        let configuration = WKWebViewConfiguration()
        // Persistent storage: the session survives a restart.
        configuration.websiteDataStore = .default()
        // An own world keeps the page from calling the handler itself.
        let world = WKContentWorld.world(name: "taskroom")
        for script in [Self.sessionScript, Self.noLinkMenuScript] {
            configuration.userContentController.addUserScript(WKUserScript(
                source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: world))
        }
        view = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        configuration.userContentController.add(self, contentWorld: world, name: "session")
        view.navigationDelegate = self
        view.uiDelegate = self
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.allowsBackForwardNavigationGestures = true
        view.allowsLinkPreview = false
        start(TaskroomAPI.baseURL)
    }

    /// Back in front. After a stay in the background Taskroom looks for a new version; without a connection the
    /// app tries again by itself, for example on the way back from Tailscale.
    func becameActive(fromBackground: Bool) {
        if let target {
            if !busy { start(target) }
        } else if fromBackground || state == .unreachable {
            // Also during an earlier check: it may have begun before Tailscale was on.
            check()
        }
    }

    func tryAgain() {
        guard !busy else { return }
        if let target { start(target) } else { check() }
    }

    func open(_ link: DeepLink) {
        guard case .task(let id) = link else { return }
        let address = TaskroomAPI.baseURL.appendingPathComponent("tasks/\(id)")
        guard target == nil else { return start(address) }
        // Inside the page if possible: loading it anew would lose text that has been started.
        run("""
            if (!window.taskroomApp) return 'missing';
            window.taskroomApp.openTask(id);
            return 'opened';
            """, ["id": id]) { [weak self] answer in
            if answer != "opened" { self?.start(address) }
        }
    }

    private func start(_ address: URL) {
        target = address
        silentRetries = 0
        // The message stays until a page stands, anything else would flicker.
        if state == .ready { state = .loading }
        load(address)
    }

    private func load(_ address: URL) {
        attempts += 1
        busy = true
        // Never from the cache, so a new version shows up even if an older one was stored (spec M7, story 1).
        view.load(URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10))
    }

    /// Asks the page that is already there, because only it knows whether text has been started.
    private func check() {
        attempts += 1
        busy = true
        let attempt = attempts
        run("return window.taskroomApp ? await window.taskroomApp.returned() : 'ready';") { [weak self] answer in
            // If the page is loading a new version, the end of that load decides.
            guard let self, self.attempts == attempt, self.target == nil else { return }
            if answer == "offline" { self.showUnreachable() } else { self.showPage() }
        }
    }

    /// The start page can arrive while its files do not. That would leave an empty screen.
    private func finish() {
        let attempt = attempts
        run("""
            for (let i = 0; i < 30; i += 1) {
              if (window.taskroomApp || document.querySelector('#root > *')) return 'ready';
              await new Promise((resolve) => setTimeout(resolve, 100));
            }
            return 'blank';
            """) { [weak self] answer in
            guard let self, self.attempts == attempt else { return }
            if answer == "blank" { return self.failed(nil) }
            self.target = nil
            self.silentRetries = 0
            self.showPage()
            // Taskroom has just answered, so the connection is up: the best moment for the widget.
            WidgetCenter.shared.reloadAllTimelines()
        }
    }

    private func showPage() {
        busy = false
        state = .ready
    }

    private func run(_ script: String, _ arguments: [String: Any] = [:], then: @escaping (String?) -> Void) {
        view.callAsyncJavaScript(script, arguments: arguments, in: nil, in: .page) { result in
            then((try? result.get()) as? String)
        }
    }

    private func showUnreachable() {
        busy = false
        view.endEditing(true)
        state = .unreachable
    }

    private func failed(_ error: Error?) {
        // Replaced by a newer load, or stopped here on purpose (WebKit 102): no failure.
        if let code = (error as NSError?)?.code, code == NSURLErrorCancelled || code == 102 { return }
        guard let target else { return }
        // VPN On Demand may only wake up through the first request.
        guard silentRetries < 2 else { return showUnreachable() }
        silentRetries += 1
        let attempt = attempts
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            if let self, self.attempts == attempt { self.load(target) }
        }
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
        let isNew = session != SharedStore.loadSession()
        if isNew { SharedStore.save(session) }
        // After the session, or a request of the widget that is just ending could write it again. Even if the
        // session was gone already: The widget drops a rejected one, but leaves the last state.
        if session == nil { SharedStore.lastState = nil }
        guard isNew else { return }
        WidgetCenter.shared.reloadAllTimelines()
    }
}

extension WebModel: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        finish()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    /// iOS ends the page of an app in the background when it needs the memory.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        let address = webView.url.flatMap { isTaskroom($0) ? $0 : nil } ?? TaskroomAPI.baseURL
        if UIApplication.shared.applicationState == .background {
            // Loading now could switch on Tailscale, a retry that is still waiting as well. `becameActive` loads it.
            attempts += 1
            target = address
            busy = false
        } else {
            start(address)
        }
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let isMainFrame = action.targetFrame?.isMainFrame == true
        if isTaskroom(action.request.url) || action.targetFrame?.isMainFrame == false {
            // Also for a load that the page starts itself, so that a failure is repeated at the same place.
            if isMainFrame { target = action.request.url }
            decisionHandler(.allow)
            return
        }
        // Links in a note open in the browser, not inside the shell.
        decisionHandler(.cancel)
        openOutside(action.request.url)
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        // For example while the server restarts: Tailscale answers, Taskroom does not.
        if response.isForMainFrame, let status = (response.response as? HTTPURLResponse)?.statusCode, status >= 500 {
            decisionHandler(.cancel)
            failed(nil)
            return
        }
        decisionHandler(.allow)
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
