import AppIntents
internal import ExpoAppIntents

/// "Add expense" action for Shortcuts. Meant for the "When I get a notification from Wallet" automation
/// (Amount = notification body, Merchant = subtitle, Date = date) or the Wallet / Transaction trigger.
/// Amount is text and is parsed in JS (src/autoCapture.ts). Runs without opening the app; the
/// expense is queued natively and filed into a category the next time Shiftbook opens.
struct AddExpenseIntent: AppIntent {
  static let title: LocalizedStringResource = "Add Expense"
  static let description = IntentDescription(
    "Records a payment in Shiftbook. Amount can be a number or any text with an amount, e.g. the body of a Wallet notification (\"150,00 ₴ ATB\"). Use it in a \"When I get a notification from Wallet\" or Wallet/Transaction automation."
  )
  static let openAppWhenRun: Bool = false

  @Parameter(title: "Amount", description: "A number or text that contains the amount, like a Wallet notification body.")
  var amount: String

  @Parameter(title: "Merchant", default: "")
  var merchant: String

  @Parameter(title: "Date")
  var date: Date?

  @Parameter(title: "Card")
  var card: String?

  static var parameterSummary: some ParameterSummary {
    Summary("Add expense \(\.$amount) at \(\.$merchant)") {
      \.$date
      \.$card
    }
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    var params: AppIntentParams = [
      "text": .string(amount),
      "merchant": .string(merchant),
      "ts": .double((date ?? Date()).timeIntervalSince1970 * 1000),
    ]
    if let card = card, !card.isEmpty { params["card"] = .string(card) }
    await AppIntentDispatcher.shared.dispatch(name: "addExpense", params: params)
    return .result(dialog: "Shiftbook: \(merchant.isEmpty ? amount : merchant)")
  }
}

/// Same, but for money coming in (refunds, transfers).
struct AddIncomeIntent: AppIntent {
  static let title: LocalizedStringResource = "Add Income"
  static let description = IntentDescription("Records incoming money in Shiftbook.")
  static let openAppWhenRun: Bool = false

  @Parameter(title: "Amount", description: "A number or text that contains the amount.")
  var amount: String

  @Parameter(title: "From", default: "")
  var merchant: String

  static var parameterSummary: some ParameterSummary {
    Summary("Add income \(\.$amount) from \(\.$merchant)")
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    await AppIntentDispatcher.shared.dispatch(name: "addIncome", params: [
      "text": .string(amount),
      "merchant": .string(merchant),
      "ts": .double(Date().timeIntervalSince1970 * 1000),
    ])
    return .result(dialog: "Shiftbook: +\(amount)")
  }
}
