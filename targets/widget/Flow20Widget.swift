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

private let defaultPayload = FlowPayload(
    date: "",
    streak: 0,
    freezes: 0,
    progress: 0,
    minutes: 0,
    mode: "normal",
    steps: [
        FlowStep(key: "review", title: "Ôn từ cũ", done: false, active: true),
        FlowStep(key: "learn", title: "Nạp từ mới", done: false, active: false),
        FlowStep(key: "listen", title: "Nghe & Đọc", done: false, active: false),
        FlowStep(key: "shadow", title: "Shadowing", done: false, active: false),
    ],
    nextStep: "review",
    words: [FlowWord(term: "mitigate", meaning: "giảm nhẹ, làm dịu bớt", ipa: "/ˈmɪt.ɪ.ɡeɪt/")],
    updatedAt: 0
)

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
        FlowEntry(date: Date(), payload: defaultPayload, word: defaultPayload.words.first)
    }

    func getSnapshot(in context: Context, completion: @escaping (FlowEntry) -> Void) {
        let p = load()
        completion(FlowEntry(date: Date(), payload: p, word: p.words.first))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FlowEntry>) -> Void) {
        let p = load()
        let now = Date()
        let pool = p.words.isEmpty ? defaultPayload.words : p.words
        // Xoay vòng từ vựng mỗi 30 phút
        var entries: [FlowEntry] = []
        for i in 0..<min(8, max(1, pool.count)) {
            let entryDate = Calendar.current.date(byAdding: .minute, value: i * 30, to: now) ?? now
            entries.append(FlowEntry(date: entryDate, payload: p, word: pool[i % pool.count]))
        }
        let nextRefresh = Calendar.current.date(byAdding: .hour, value: 4, to: now) ?? now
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
}

struct SmallWidgetView: View {
    let entry: FlowEntry
    private var totalMin: Int { entry.payload.mode == "emergency" ? 5 : 20 }
    private var doneMin: Int { min(totalMin, Int((entry.payload.progress * Double(totalMin)).rounded())) }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("FLOW20")
                    .font(.system(size: 10, weight: .bold))
                    .tracking(1.2)
                    .foregroundColor(.fDim)
                Spacer()
                HStack(spacing: 3) {
                    Image(systemName: "flame.fill")
                        .font(.system(size: 11))
                        .foregroundColor(.fViolet)
                    Text("\(entry.payload.streak)")
                        .font(.system(size: 13, weight: .bold, design: .monospaced))
                        .foregroundColor(.fText)
                }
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
                            AngularGradient(colors: [.fBlue, .fViolet, .fBlue], center: .center),
                            style: StrokeStyle(lineWidth: 7, lineCap: .round)
                        )
                        .rotationEffect(.degrees(-90))
                    VStack(spacing: 0) {
                        Text("\(doneMin)")
                            .font(.system(size: 22, weight: .light, design: .monospaced))
                            .foregroundColor(.fText)
                        Text("/\(totalMin)p")
                            .font(.system(size: 10, design: .monospaced))
                            .foregroundColor(.fDim)
                    }
                }
                .frame(width: 78, height: 78)
                Spacer()
            }

            Spacer(minLength: 0)
        }
        .padding(14)
        .widgetURL(URL(string: "flow20://session?step=\(entry.payload.nextStep)"))
    }
}

struct MediumWidgetView: View {
    let entry: FlowEntry

    var body: some View {
        HStack(spacing: 12) {
            // Trái: 4 mục học + streak
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text("FLOW20")
                        .font(.system(size: 10, weight: .bold))
                        .tracking(1.1)
                        .foregroundColor(.fDim)
                    Spacer()
                    HStack(spacing: 3) {
                        Image(systemName: "flame.fill")
                            .font(.system(size: 10))
                            .foregroundColor(.fViolet)
                        Text("\(entry.payload.streak)")
                            .font(.system(size: 12, weight: .bold, design: .monospaced))
                            .foregroundColor(.fText)
                    }
                }

                Spacer(minLength: 2)

                ForEach(entry.payload.steps) { step in
                    HStack(spacing: 6) {
                        Image(systemName: step.done ? "checkmark.circle.fill" : (step.active ? "circle.dotted" : "circle"))
                            .font(.system(size: 12))
                            .foregroundColor(step.done ? .fGreen : (step.active ? .fBlue : .fDim.opacity(0.6)))
                        Text(step.title)
                            .font(.system(size: 12, weight: step.active ? .semibold : .regular))
                            .foregroundColor(step.done ? .fDim : .fText)
                            .lineLimit(1)
                    }
                }

                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            // Phải: từ vựng đến hạn ôn
            VStack(alignment: .leading, spacing: 5) {
                Text("ÔN NHANH")
                    .font(.system(size: 9, weight: .bold))
                    .tracking(1.1)
                    .foregroundColor(.fBlue)

                if let w = entry.word {
                    Text(w.term)
                        .font(.system(size: 16, weight: .bold))
                        .foregroundColor(.fText)
                        .lineLimit(2)
                        .minimumScaleFactor(0.8)
                    if !w.ipa.isEmpty {
                        Text(w.ipa)
                            .font(.system(size: 10, design: .monospaced))
                            .foregroundColor(.fDim)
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
            .padding(10)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(Color.fCard)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Color.white.opacity(0.08), lineWidth: 0.5)
            )
        }
        .padding(14)
        .widgetURL(URL(string: "flow20://session?step=\(entry.payload.nextStep)"))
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
