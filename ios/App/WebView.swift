import SwiftUI
import WebKit
import WidgetKit

/// Shows Taskroom and hands its session and look to the widget. Everything that depends on what is going on inside
/// Taskroom is decided there (`web/src/app/iphoneApp.ts`).
@MainActor
final class WebModel: NSObject, ObservableObject {
    enum State { case loading, ready, unreachable }

    @Published private(set) var state = State.loading
    /// A load or a check is running.
    @Published private(set) var busy = false
    /// The last one the page reported, so that messages look right even before Taskroom has loaded.
    @Published private(set) var look = SharedStore.look

    let view: WKWebView
    /// The address still to be loaded; `nil` once a page stands. Not `nil` and not `busy`: iOS ended the page in the
    /// background, and it has to be loaded on coming back.
    private var target: URL? = TaskroomAPI.baseURL
    private var silentRetries = 0
    /// Counts loads and checks, so that a late answer or a delayed retry never disturbs a newer one.
    private var attempts = 0
    /// The accent color last tried for the app icon, so that a refusal by iOS is not repeated until the next start.
    private var iconAccentColor: Look.AccentColor?
    private var iconIsChanging = false

    /// Reports what the page has stored whenever it changes: the session (sign in, renewal and sign out) and the look.
    /// The session once more after coming back, because the widget may have dropped it in the meantime.
    private static let reportScript = """
    (() => {
      const stored = {
        session: () => localStorage.getItem('pocketbase_auth') || '',
        look: () => JSON.stringify({
          appearance: localStorage.getItem('taskroom.appearance'),
          accentColor: localStorage.getItem('taskroom.accentColor'),
        }),
      };
      const last = {};
      const send = () => {
        for (const name in stored) {
          const value = stored[name]();
          if (value === last[name]) continue;
          last[name] = value;
          window.webkit.messageHandlers[name].postMessage(value);
        }
      };
      send();
      setInterval(send, 1000);
      // The page shows a new look at once, by attributes of this element. The strip under the clock keeps up.
      new MutationObserver(send).observe(document.documentElement, { attributes: true });
      document.addEventListener('visibilitychange', () => { delete last.session; });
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
        for script in [Self.reportScript, Self.noLinkMenuScript] {
            configuration.userContentController.addUserScript(WKUserScript(
                source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: world))
        }
        view = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        for name in ["session", "look"] {
            configuration.userContentController.add(self, contentWorld: world, name: name)
        }
        // These are for the page itself: the Settings ask and choose with them (`web/src/app/appIcon.ts`).
        for name in ["appIcon", "appIconAppearance"] {
            configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: name)
        }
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
        switch link {
        case .home: break
        case .task(let id): open("tasks/\(id)", with: "openTask", id)
        case .teps: open("teps", with: "openTeps")
        }
    }

    private func open(_ path: String, with method: String, _ id: String = "") {
        let address = TaskroomAPI.baseURL.appendingPathComponent(path)
        guard target == nil else { return start(address) }
        // Inside the page if possible: loading it anew would lose text that has been started. A page from before M9
        // does not know TEPs yet; it is about to load the new version, unless it holds such a text.
        run("""
            if (!window.taskroomApp) return 'missing';
            window.taskroomApp[method]?.(id);
            return 'opened';
            """, ["method": method, "id": id]) { [weak self] answer in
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
        colorIcon()
    }

    /// The app icon follows the Accent color. iOS shows a message for it, so only while Taskroom is in front.
    private func colorIcon() {
        let accentColor = look.accentColor
        guard state == .ready, !iconIsChanging, iconAccentColor != accentColor, AppIcon.isChoosable,
              UIApplication.shared.applicationState == .active else { return }
        iconAccentColor = accentColor
        iconIsChanging = true
        Task {
            // Refused by iOS: The color of the app itself has changed all the same.
            try? await AppIcon.current.choose(in: accentColor)
            iconIsChanging = false
            // Chosen anew while the message was still open.
            colorIcon()
        }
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
        guard isFromTaskroom(message), let text = message.body as? String else { return }
        switch message.name {
        case "session": receive(session: text)
        case "look": receive(Look(reported: text))
        default: break
        }
    }

    private func isFromTaskroom(_ message: WKScriptMessage) -> Bool {
        message.frameInfo.isMainFrame && message.frameInfo.securityOrigin.host == TaskroomAPI.baseURL.host()
    }

    private func receive(_ reported: Look) {
        guard reported != look else { return }
        look = reported
        SharedStore.look = reported
        WidgetCenter.shared.reloadAllTimelines()
        colorIcon()
    }

    private func receive(session text: String) {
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

extension WebModel: WKScriptMessageHandlerWithReply {
    /// An empty wish only asks. The answer always comes from the icon that iOS reports, never from the wish.
    func userContentController(
        _ controller: WKUserContentController, didReceive message: WKScriptMessage,
        replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void
    ) {
        guard isFromTaskroom(message), AppIcon.isChoosable, let wish = message.body as? String else {
            return replyHandler(nil, "unavailable")
        }
        let isAppearance = message.name == "appIconAppearance"
        if wish.isEmpty { return replyHandler(chosenIcon(isAppearance), nil) }
        var icon = AppIcon.current
        if isAppearance, let appearance = AppIcon.Appearance(rawValue: wish) {
            icon.appearance = appearance
        } else if !isAppearance, let form = AppIcon.Form(rawValue: wish) {
            icon.form = form
        } else {
            return replyHandler(nil, "unknown icon")
        }
        let wanted = icon
        Task {
            do {
                try await wanted.choose(in: look.accentColor)
                replyHandler(chosenIcon(isAppearance), nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        }
    }

    private func chosenIcon(_ isAppearance: Bool) -> String {
        isAppearance ? AppIcon.current.appearance.rawValue : AppIcon.current.form.rawValue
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
