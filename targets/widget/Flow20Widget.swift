import WidgetKit
import SwiftUI

private let appGroup = "group.com.flow20.app"

struct FlowStep: Codable, Identifiable {
    let key: String
    let title: String
    let done: Bool
    let active: Bool
    var id: String { key }
}

struct FlowWord: Codable {
    let term: String
    let meaning: String
    let ipa: String
}

struct FlowPayload: Codable {
    let date: String
    let streak: Int
    let freezes: Int
    let progress: Double
    let minutes: Int
    let mode: String
    let steps: [FlowStep]
    let nextStep: String
    let words: [FlowWord]
    let updatedAt: Double
}

struct FlowEntry: TimelineEntry {
    let date: Date
    let payload: FlowPayload
    let word: FlowWord?
}

private let defaultSteps: [FlowStep] = [
    FlowStep(key: "review", title: "Ôn từ cũ", done: false, active: true),
    FlowStep(key: "learn", title: "Nạp từ mới", done: false, active: false),
    FlowStep(key: "listen", title: "Nghe & Đọc", done: false, active: false),
    FlowStep(key: "shadow", title: "Shadowing", done: false, active: false),
]

private let defaultWords: [FlowWord] = [
    FlowWord(term: "mitigate", meaning: "giảm nhẹ, làm dịu bớt (tác hại)", ipa: "/ˈmɪt.ɪ.ɡeɪt/"),
    FlowWord(term: "ubiquitous", meaning: "có mặt ở khắp mọi nơi", ipa: "/juːˈbɪk.wɪ.təs/"),
]

private let defaultPayload = FlowPayload(
    date: "",
    streak: 0,
    freezes: 0,
    progress: 0,
    minutes: 0,
    mode: "normal",
    steps: defaultSteps,
    nextStep: "review",
    words: defaultWords,
    updatedAt: 0
)

private func dayKey(for date: Date) -> String {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: date)
}

/// Nếu payload lưu từ ngày hôm trước, reset tiến độ hiển thị cho ngày mới
/// (vẫn giữ số streak và kho từ vựng đến hạn ôn).
private func normalized(_ p: FlowPayload, for date: Date) -> FlowPayload {
    let today = dayKey(for: date)
    guard !p.date.isEmpty, p.date != today else { return p }
    return FlowPayload(
        date: today,
        streak: p.streak,
        freezes: p.freezes,
        progress: 0,
        minutes: 0,
        mode: "normal",
        steps: defaultSteps,
        nextStep: "review",
        words: p.words.isEmpty ? defaultWords : p.words,
        updatedAt: p.updatedAt
    )
}

struct FlowProvider: TimelineProvider {
    private func load() -> FlowPayload {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let raw = defaults.string(forKey: "flow20"),
              let data = raw.data(using: .utf8),
              let decoded = try? JSONDecoder().decode(FlowPayload.self, from: data) else {
            return defaultPayload
        }
        return decoded
    }

    func placeholder(in context: Context) -> FlowEntry {
        FlowEntry(date: Date(), payload: defaultPayload, word: defaultWords.first)
    }

    func getSnapshot(in context: Context, completion: @escaping (FlowEntry) -> Void) {
        let now = Date()
        let p = normalized(load(), for: now)
        completion(FlowEntry(date: now, payload: p, word: p.words.first ?? defaultWords.first))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FlowEntry>) -> Void) {
        let raw = load()
        let now = Date()
        let cal = Calendar.current
        let p = normalized(raw, for: now)
        let pool = p.words.isEmpty ? defaultWords : p.words

        // Xoay vòng từ vựng mỗi 30 phút trong 4 giờ tới
        var entries: [FlowEntry] = []
        let count = min(8, max(1, pool.count))
        let startOffset = Int(now.timeIntervalSince1970 / 1800) % pool.count
        for i in 0..<count {
            let entryDate = cal.date(byAdding: .minute, value: i * 30, to: now) ?? now
            let ep = normalized(raw, for: entryDate)
            let word = pool[(startOffset + i) % pool.count]
            entries.append(FlowEntry(date: entryDate, payload: ep, word: word))
        }

        // Bảo đảm làm mới đúng 00:00 ngày hôm sau để reset vòng tiến độ
        let tomorrowStart = cal.startOfDay(for: cal.date(byAdding: .day, value: 1, to: now) ?? now)
        let fourHoursLater = cal.date(byAdding: .hour, value: 4, to: now) ?? now
        let nextRefresh = min(tomorrowStart, fourHoursLater)
        completion(Timeline(entries: entries, policy: .after(nextRefresh)))
    }
}

private extension Color {
    static let fBg = Color(red: 5/255, green: 6/255, blue: 10/255)
    static let fCard = Color(red: 14/255, green: 17/255, blue: 24/255)
    static let fBlue = Color(red: 76/255, green: 141/255, blue: 255/255)
    static let fViolet = Color(red: 155/255, green: 123/255, blue: 255/255)
    static let fGreen = Color(red: 61/255, green: 220/255, blue: 151/255)
    static let fText = Color(red: 236/255, green: 238/255, blue: 244/255)
    static let fDim = Color(red: 146/255, green: 152/255, blue: 170/255)
    static let fFaint = Color(red: 91/255, green: 97/255, blue: 117/255)
}

private func sessionURL(step: String) -> URL {
    URL(string: "flow20://session?step=\(step)") ?? URL(string: "flow20://session")!
}

struct SmallWidgetView: View {
    let entry: FlowEntry
    private var totalMin: Int { entry.payload.mode == "emergency" ? 5 : 20 }
    private var doneMin: Int { min(totalMin, Int((entry.payload.progress * Double(totalMin)).rounded())) }
    private var completed: Bool { entry.payload.progress >= 0.999 }
    private var nextTitle: String {
        if completed { return "Hoàn thành" }
        return entry.payload.steps.first(where: { $0.key == entry.payload.nextStep })?.title ?? "Ôn từ cũ"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("FLOW20")
                    .font(.system(size: 10, weight: .bold))
                    .tracking(1.2)
                    .foregroundColor(.fFaint)
                Spacer()
                HStack(spacing: 3) {
                    Image(systemName: "flame.fill")
                        .font(.system(size: 10))
                        .foregroundColor(.fViolet)
                    Text("\(entry.payload.streak)")
                        .font(.system(size: 12, weight: .bold, design: .monospaced))
                        .foregroundColor(.fText)
                }
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .background(Color.fViolet.opacity(0.14))
                .clipShape(Capsule())
            }

            Spacer(minLength: 0)

            HStack {
                Spacer()
                ZStack {
                    Circle()
                        .stroke(Color.white.opacity(0.08), lineWidth: 7)
                    Circle()
                        .trim(from: 0, to: CGFloat(max(0.02, min(1.0, entry.payload.progress))))
                        .stroke(
                            LinearGradient(colors: [.fBlue, .fViolet], startPoint: .topLeading, endPoint: .bottomTrailing),
                            style: StrokeStyle(lineWidth: 7, lineCap: .round)
                        )
                        .rotationEffect(.degrees(-90))
                    VStack(spacing: -1) {
                        Text("\(doneMin)")
                            .font(.system(size: 22, weight: .semibold, design: .monospaced))
                            .foregroundColor(.fText)
                        Text("/\(totalMin)p")
                            .font(.system(size: 10, design: .monospaced))
                            .foregroundColor(.fDim)
                    }
                }
                .frame(width: 74, height: 74)
                Spacer()
            }

            Spacer(minLength: 0)

            HStack(spacing: 4) {
                Circle()
                    .fill(completed ? Color.fGreen : Color.fBlue)
                    .frame(width: 5, height: 5)
                Text(nextTitle)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundColor(completed ? .fGreen : .fDim)
                    .lineLimit(1)
            }
        }
        .padding(14)
        .widgetURL(sessionURL(step: entry.payload.nextStep))
    }
}

struct MediumWidgetView: View {
    let entry: FlowEntry

    var body: some View {
        HStack(spacing: 12) {
            // Trái: 4 mục học + chuỗi Streak
            Link(destination: sessionURL(step: entry.payload.nextStep)) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 6) {
                        Text("FLOW20")
                            .font(.system(size: 10, weight: .bold))
                            .tracking(1.1)
                            .foregroundColor(.fFaint)
                        Spacer()
                        HStack(spacing: 3) {
                            Image(systemName: "flame.fill")
                                .font(.system(size: 10))
                                .foregroundColor(.fViolet)
                            Text("\(entry.payload.streak)")
                                .font(.system(size: 12, weight: .bold, design: .monospaced))
                                .foregroundColor(.fText)
                        }
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(Color.fViolet.opacity(0.14))
                        .clipShape(Capsule())
                    }

                    Spacer(minLength: 2)

                    ForEach(entry.payload.steps) { step in
                        HStack(spacing: 7) {
                            Image(systemName: step.done ? "checkmark.circle.fill" : (step.active ? "circle.dotted" : "circle"))
                                .font(.system(size: 12))
                                .foregroundColor(step.done ? .fGreen : (step.active ? .fBlue : .fFaint))
                            Text(step.title)
                                .font(.system(size: 12, weight: step.active ? .semibold : .regular))
                                .foregroundColor(step.done ? .fDim : .fText)
                                .strikethrough(step.done, color: .fFaint)
                                .lineLimit(1)
                        }
                    }

                    Spacer(minLength: 0)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            }

            // Phải: từ vựng đến hạn ôn
            Link(destination: sessionURL(step: "review")) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text("ÔN NHANH")
                            .font(.system(size: 9, weight: .bold))
                            .tracking(1.1)
                            .foregroundColor(.fBlue)
                        Spacer()
                        Image(systemName: "arrow.up.right")
                            .font(.system(size: 9, weight: .semibold))
                            .foregroundColor(.fFaint)
                    }

                    if let w = entry.word {
                        Text(w.term)
                            .font(.system(size: 16, weight: .bold))
                            .foregroundColor(.fText)
                            .lineLimit(2)
                            .minimumScaleFactor(0.8)
                        if !w.ipa.isEmpty {
                            Text(w.ipa)
                                .font(.system(size: 10, design: .monospaced))
                                .foregroundColor(.fFaint)
                                .lineLimit(1)
                        }
                        Spacer(minLength: 2)
                        Text(w.meaning)
                            .font(.system(size: 12))
                            .foregroundColor(.fDim)
                            .lineLimit(3)
                    } else {
                        Spacer()
                        Text("Chạm để bắt đầu 20 phút hôm nay")
                            .font(.system(size: 12))
                            .foregroundColor(.fDim)
                        Spacer()
                    }
                }
                .padding(11)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .background(Color.fCard)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(
                            LinearGradient(colors: [Color.fBlue.opacity(0.35), Color.white.opacity(0.06)], startPoint: .topLeading, endPoint: .bottomTrailing),
                            lineWidth: 0.75
                        )
                )
            }
        }
        .padding(14)
        .widgetURL(sessionURL(step: entry.payload.nextStep))
    }
}

struct Flow20WidgetEntryView: View {
    @Environment(\.widgetFamily) var family
    var entry: FlowEntry

    var body: some View {
        Group {
            if family == .systemSmall {
                SmallWidgetView(entry: entry)
            } else {
                MediumWidgetView(entry: entry)
            }
        }
        .containerBackground(for: .widget) {
            Color.fBg
        }
    }
}

struct Flow20Widget: Widget {
    let kind: String = "Flow20Widget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FlowProvider()) { entry in
            Flow20WidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Flow20")
        .description("Tiến độ 20 phút, chuỗi ngày học và từ vựng đến hạn ôn.")
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    }
}
