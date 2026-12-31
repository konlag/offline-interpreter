import UIKit
import WebKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = InterpreterViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    // The two speakers read the phone without regularly touching it.
    // Re-enable the system idle timer whenever the scene is not active.
    func sceneDidBecomeActive(_ scene: UIScene) {
        UIApplication.shared.isIdleTimerDisabled = true
        notifyWebLifecycle(true)
    }

    func sceneWillResignActive(_ scene: UIScene) {
        notifyWebLifecycle(false)
        UIApplication.shared.isIdleTimerDisabled = false
    }

    private func notifyWebLifecycle(_ active: Bool) {
        guard let controller = window?.rootViewController as? CAPBridgeViewController else { return }
        controller.webView?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('interpreter-native-lifecycle',{detail:{active:\(active)}}));", completionHandler: nil)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        UIApplication.shared.isIdleTimerDisabled = false
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        UIApplication.shared.isIdleTimerDisabled = false
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

// A local file export, available in Files > On My iPhone > Offline Interpreter.
class InterpreterViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ConversationStoragePlugin())
    }
}

@objc(ConversationStoragePlugin)
class ConversationStoragePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ConversationStoragePlugin"
    let jsName = "ConversationStorage"
    let pluginMethods = [CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)]

    @objc func save(_ call: CAPPluginCall) {
        guard let name = call.getString("name"),
              name.range(of: #"^[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{3}\.txt$"#, options: .regularExpression) != nil,
              let text = call.getString("text") else {
            call.reject("Invalid transcript")
            return
        }
        do {
            let manager = FileManager.default
            let documents = try manager.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            let downloads = documents.appendingPathComponent("Downloads", isDirectory: true)
            try manager.createDirectory(at: downloads, withIntermediateDirectories: true)
            let stem = String(name.dropLast(4))
            var file = downloads.appendingPathComponent(name)
            var index = 1
            while manager.fileExists(atPath: file.path) {
                file = downloads.appendingPathComponent("\(stem)-\(index).txt")
                index += 1
            }
            try Data(text.utf8).write(to: file, options: .atomic)
            call.resolve(["name": file.lastPathComponent])
        } catch {
            call.reject("Could not save transcript to Downloads")
        }
    }
}
