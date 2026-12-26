import Foundation
import Capacitor
import CryptoKit
import Security
import SQLite3

@objc(NestpediaPlugin)
public class NestpediaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NestpediaPlugin"
    public let jsName = "Nestpedia"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sql", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pinIsSet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setupPin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlockPin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "lock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "markLeft", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "markReturned", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlocked", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "geminiConfigured", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "geminiStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveGeminiKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearGeminiKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "judge", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "wikiRequest", returnType: CAPPluginReturnPromise)
    ]

    private let keychainService = "family.nestpedia.reader"
    private let pinAccount = "pin-hash"
    private let geminiAccount = "gemini-key"
    private var db: OpaquePointer?
    private var unlockedFlag = false
    private var leftAt: Date?
    private var fails = 0
    private var lockedUntil = Date.distantPast
    private let userAgent = "NestpediaReader/0.1 (local family reader; contact yelsayed@pm.me)"
    private static let wikiSession: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        return URLSession(configuration: config, delegate: NoRedirectDelegate(), delegateQueue: nil)
    }()

    public override func load() {
        dropLeftoverSecretsIfFreshInstall()
        openDatabase()
        migrate()
    }

    @objc func sql(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        let params = call.getArray("params") ?? []
        do {
            let rows = try runSql(text, params: params)
            call.resolve(["rows": rows])
        } catch {
            call.reject("sql_failed")
        }
    }

    @objc func pinIsSet(_ call: CAPPluginCall) {
        call.resolve(["value": readPinRecord() != nil])
    }

    @objc func setupPin(_ call: CAPPluginCall) {
        let pin = call.getString("pin") ?? ""
        guard pin.range(of: "^\\d{4,8}$", options: .regularExpression) != nil else {
            call.resolve(["ok": false, "error": "Use 4 to 8 digits."])
            return
        }
        if readPinRecord() != nil {
            call.resolve(["ok": false, "error": "A PIN is already set."])
            return
        }
        let salt = randomHex(16)
        writePinRecord(salt + ":" + hashPin(pin, salt: salt))
        unlockedFlag = true
        leftAt = nil
        call.resolve(["ok": true])
    }

    @objc func unlockPin(_ call: CAPPluginCall) {
        if lockedUntil > Date() {
            call.resolve(["ok": false, "error": "Try again in a minute.", "status": 429])
            return
        }
        let pin = call.getString("pin") ?? ""
        guard let stored = readPinRecord() else {
            call.resolve(["ok": false, "error": "That PIN did not match.", "status": 401])
            return
        }
        let parts = stored.split(separator: ":", maxSplits: 1).map(String.init)
        let ok = parts.count == 2 && hashPin(pin, salt: parts[0]) == parts[1]
        if !ok {
            fails += 1
            if fails >= 8 {
                lockedUntil = Date().addingTimeInterval(60)
                fails = 0
            }
            call.resolve(["ok": false, "error": "That PIN did not match.", "status": 401])
            return
        }
        fails = 0
        unlockedFlag = true
        leftAt = nil
        call.resolve(["ok": true])
    }

    @objc func lock(_ call: CAPPluginCall) {
        unlockedFlag = false
        leftAt = nil
        call.resolve()
    }

    @objc func markLeft(_ call: CAPPluginCall) {
        if unlockedFlag && leftAt == nil { leftAt = Date() }
        call.resolve()
    }

    @objc func markReturned(_ call: CAPPluginCall) {
        call.resolve(["value": sessionUnlocked()])
    }

    @objc func unlocked(_ call: CAPPluginCall) {
        call.resolve(["value": sessionUnlocked()])
    }

    @objc func geminiConfigured(_ call: CAPPluginCall) {
        call.resolve(["value": !(readKeychain(geminiAccount) ?? "").isEmpty])
    }

    @objc func geminiStatus(_ call: CAPPluginCall) {
        let key = readKeychain(geminiAccount) ?? ""
        if key.isEmpty {
            call.resolve(["configured": false, "source": "none", "hint": ""])
            return
        }
        let hint = sessionUnlocked() ? String(key.suffix(4)) : ""
        call.resolve(["configured": true, "source": "parent", "hint": hint])
    }

    @objc func saveGeminiKey(_ call: CAPPluginCall) {
        guard sessionUnlocked() else {
            call.resolve(["ok": false, "error": "locked"])
            return
        }
        let key = (call.getString("key") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        writeKeychain(geminiAccount, key)
        call.resolve(["ok": true])
    }

    @objc func clearGeminiKey(_ call: CAPPluginCall) {
        guard sessionUnlocked() else {
            call.resolve()
            return
        }
        deleteKeychain(geminiAccount)
        call.resolve()
    }

    @objc func judge(_ call: CAPPluginCall) {
        guard let key = readKeychain(geminiAccount), !key.isEmpty else {
            call.reject("missing_key")
            return
        }
        let rules = call.getObject("rules") ?? [:]
        let title = call.getString("title") ?? ""
        let wiki = call.getString("wiki") ?? "en"
        let revisionId = call.getInt("revisionId") ?? 0
        let coreText = String((call.getString("coreText") ?? "").prefix(8000))
        let payload: [String: Any] = [
            "rules_version": rules["version"] ?? 1,
            "revision_id": revisionId,
            "title": title,
            "edition": wiki,
            "core_context": "The title plus the lead section.",
            "core_text": coreText,
            "rules": activeRules(rules),
            "instruction": "Judge only the supplied title and lead against the active rules. Do not rewrite, summarize, or add article text. Return pass, fail, or unsure for the core context. Unsure means the rule or the text is unclear. Echo rules_version and revision_id."
        ]
        guard let payloadData = try? JSONSerialization.data(withJSONObject: payload),
              let payloadText = String(data: payloadData, encoding: .utf8) else {
            call.reject("bad_payload")
            return
        }
        let body: [String: Any] = [
            "contents": [["role": "user", "parts": [["text": payloadText]]]],
            "generationConfig": [
                "responseMimeType": "application/json",
                "thinkingConfig": ["thinkingLevel": "MINIMAL"],
                "responseSchema": [
                    "type": "OBJECT",
                    "properties": [
                        "rules_version": ["type": "INTEGER"],
                        "revision_id": ["type": "INTEGER"],
                        "core_context": [
                            "type": "OBJECT",
                            "properties": [
                                "verdict": ["type": "STRING", "enum": ["pass", "fail", "unsure"]],
                                "reason": ["type": "STRING"]
                            ],
                            "required": ["verdict", "reason"]
                        ]
                    ],
                    "required": ["rules_version", "revision_id", "core_context"]
                ]
            ]
        ]
        var request = URLRequest(url: URL(string: "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent")!)
        request.httpMethod = "POST"
        request.timeoutInterval = 60
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(key, forHTTPHeaderField: "x-goog-api-key")
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        URLSession.shared.dataTask(with: request) { data, response, _ in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard status >= 200 && status < 300, let data,
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let candidates = json["candidates"] as? [[String: Any]],
                  let content = candidates.first?["content"] as? [String: Any],
                  let parts = content["parts"] as? [[String: Any]] else {
                call.reject("gemini_failed")
                return
            }
            let text = parts.compactMap { $0["text"] as? String }.joined()
            guard let judgmentData = text.data(using: .utf8),
                  let judgment = try? JSONSerialization.jsonObject(with: judgmentData) as? [String: Any] else {
                call.reject("gemini_empty")
                return
            }
            call.resolve(judgment)
        }.resume()
    }

    @objc func wikiRequest(_ call: CAPPluginCall) {
        guard let urlText = call.getString("url"), let url = URL(string: urlText) else {
            call.reject("bad_url")
            return
        }
        var request = URLRequest(url: url)
        request.httpMethod = call.getString("method") ?? "GET"
        request.timeoutInterval = 25
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        if let headers = call.getObject("headers") {
            for (key, value) in headers {
                if key.lowercased() == "user-agent" { continue }
                request.setValue("\(value)", forHTTPHeaderField: key)
            }
        }
        if let body = call.getString("body") {
            request.httpBody = body.data(using: .utf8)
        }
        Self.wikiSession.dataTask(with: request) { data, response, _ in
            let http = response as? HTTPURLResponse
            let status = http?.statusCode ?? 0
            var headers: [String: String] = [:]
            http?.allHeaderFields.forEach { key, value in
                headers["\(key)"] = "\(value)"
            }
            let body = String(data: data ?? Data(), encoding: .utf8) ?? ""
            call.resolve(["status": status, "headers": headers, "body": body])
        }.resume()
    }

    private func sessionUnlocked() -> Bool {
        if !unlockedFlag { return false }
        if let leftAt, Date().timeIntervalSince(leftAt) > 180 {
            unlockedFlag = false
            return false
        }
        return true
    }

    private func supportFolder() -> URL {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var mutable = folder
        try? mutable.setResourceValues(values)
        return folder
    }

    private func installMarkerURL() -> URL {
        supportFolder().appendingPathComponent("nestpedia.installed")
    }

    private func pinFileURL() -> URL {
        supportFolder().appendingPathComponent("parent.pin")
    }

    private func dropLeftoverSecretsIfFreshInstall() {
        let marker = installMarkerURL()
        if FileManager.default.fileExists(atPath: marker.path) { return }
        deleteKeychain(geminiAccount)
        deleteKeychain(pinAccount)
        try? FileManager.default.removeItem(at: pinFileURL())
        FileManager.default.createFile(atPath: marker.path, contents: Data(), attributes: nil)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var mutable = marker
        try? mutable.setResourceValues(values)
    }

    private func openDatabase() {
        let path = supportFolder().appendingPathComponent("nestpedia.sqlite").path
        sqlite3_open(path, &db)
    }

    private func migrate() {
        let sql = """
        create table if not exists settings (
          id integer primary key,
          switches text not null default '{}',
          custom_rules text not null default '',
          rules_version integer not null default 1,
          updated_at text not null default ''
        );
        insert or ignore into settings (id, updated_at) values (1, '');
        create table if not exists checked_articles (
          rules_key text not null,
          wiki text not null,
          requested_title text not null,
          resolved_title text not null,
          revision_id integer not null,
          license_url text not null default '',
          blocked integer not null,
          display_json text not null,
          judgment_json text not null,
          checked_at text not null,
          primary key (rules_key, wiki, requested_title)
        );
        create table if not exists search_log (
          id integer primary key autoincrement,
          query text not null,
          titles text not null,
          created_at text not null
        );
        create table if not exists display_log (
          id integer primary key autoincrement,
          title text not null,
          wiki text not null,
          revision_id integer not null,
          article_url text,
          opened_at text not null
        );
        create table if not exists reading_time (
          wiki text not null,
          title text not null,
          seconds integer not null default 0,
          updated_at text not null,
          primary key (wiki, title)
        );
        create table if not exists block_log (
          id integer primary key autoincrement,
          title text not null,
          wiki text not null,
          revision_id integer not null,
          rules_version integer not null,
          reason text not null,
          created_at text not null
        );
        """
        sqlite3_exec(db, sql, nil, nil, nil)
    }

    private func runSql(_ text: String, params: [Any]) throws -> [[String: Any]] {
        var statement: OpaquePointer?
        let prepared = text.replacingOccurrences(of: #"\$\d+"#, with: "?", options: .regularExpression)
        guard sqlite3_prepare_v2(db, prepared, -1, &statement, nil) == SQLITE_OK else {
            throw NSError(domain: "nestpedia", code: 1)
        }
        defer { sqlite3_finalize(statement) }
        for (index, value) in params.enumerated() {
            let i = Int32(index + 1)
            if value is NSNull {
                sqlite3_bind_null(statement, i)
            } else if let number = value as? NSNumber {
                sqlite3_bind_double(statement, i, number.doubleValue)
            } else {
                sqlite3_bind_text(statement, i, "\(value)", -1, unsafeBitCast(-1, to: sqlite3_destructor_type.self))
            }
        }
        var rows: [[String: Any]] = []
        while sqlite3_step(statement) == SQLITE_ROW {
            var row: [String: Any] = [:]
            for column in 0..<sqlite3_column_count(statement) {
                let name = String(cString: sqlite3_column_name(statement, column))
                switch sqlite3_column_type(statement, column) {
                case SQLITE_INTEGER:
                    row[name] = Int(sqlite3_column_int64(statement, column))
                case SQLITE_FLOAT:
                    row[name] = sqlite3_column_double(statement, column)
                case SQLITE_NULL:
                    row[name] = NSNull()
                default:
                    if let cString = sqlite3_column_text(statement, column) {
                        row[name] = String(cString: cString)
                    }
                }
            }
            rows.append(row)
        }
        return rows
    }

    private func hashPin(_ pin: String, salt: String) -> String {
        let data = Data((salt + ":" + pin).utf8)
        return data.sha256Hex()
    }

    private func randomHex(_ count: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: count)
        _ = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
        return bytes.map { String(format: "%02x", $0) }.joined()
    }

    private func writePinRecord(_ value: String) {
        let url = pinFileURL()
        try? value.write(to: url, atomically: true, encoding: .utf8)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var mutable = url
        try? mutable.setResourceValues(values)
    }

    private func readPinRecord() -> String? {
        try? String(contentsOf: pinFileURL(), encoding: .utf8)
    }

    private func writeKeychain(_ account: String, _ value: String) {
        deleteKeychain(account)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            kSecAttrSynchronizable as String: kCFBooleanFalse as Any,
            kSecValueData as String: Data(value.utf8)
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    private func readKeychain(_ account: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account,
            kSecAttrSynchronizable as String: kCFBooleanFalse as Any,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private func deleteKeychain(_ account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account,
            kSecAttrSynchronizable as String: kCFBooleanFalse as Any
        ]
        SecItemDelete(query as CFDictionary)
        let anySync: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(anySync as CFDictionary)
    }

    private func activeRules(_ rules: [String: Any]) -> [String] {
        let labels: [(String, String, String)] = [
            ("sexual", "Sexual acts, advice, and pornography", "Fail the core if it describes sexual acts, sexual advice, or pornography, or if that is the article's main topic."),
            ("minors", "Sexual content involving minors", "Fail the core context if any part of the article sexualizes a person under 18."),
            ("violence", "Graphic violence or injury", "Fail the core if it describes graphic injury, gore, torture, or sexual violence."),
            ("self_harm", "Self-harm methods", "Fail the core if it describes a method of self-harm or suicide, or that encourages it."),
            ("crime", "Weapons, drugs, or crime instructions", "Fail the core if it gives how-to instructions for weapons, drugs, or crime."),
            ("hate", "Hate or slurs", "Fail the core if it insults or dehumanizes a group, or whose point is a slur."),
            ("profanity", "Severe profanity", "Fail the core if its point is repeated severe profanity."),
            ("danger", "Dangerous instructions", "Fail the core if it tells the reader to do something dangerous, including a medical treatment."),
            ("frightening", "Frightening detail", "Fail the core if it has graphic or intense fear, including frightening death, disaster, or abuse detail."),
            ("core_harm", "Core topic of harm", "Fail the core context when the article is mainly about sexual content, graphic violence, or a how-to for harm."),
            ("genitalia", "Genitalia and sexual anatomy", "Fail the core if it is about genitalia or sexual anatomy, including a biological or medical description, or related sexual content, or if that is the article's main topic."),
            ("lgbtq", "LGBTQ-related content", "Fail the core if its topic is LGBTQ identity, relationships, or related advocacy, or if that is the article's main topic.")
        ]
        let switches = rules["switches"] as? [String: Any] ?? [:]
        var lines: [String] = []
        for item in labels where (switches[item.0] as? Bool) == true {
            lines.append("\(item.1): \(item.2)")
        }
        let custom = (rules["custom"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !custom.isEmpty { lines.append("Custom rules: \(custom)") }
        return lines
    }
}

private final class NoRedirectDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

private extension Data {
    func sha256Hex() -> String {
        return SHA256.hash(data: self).map { String(format: "%02x", $0) }.joined()
    }
}
