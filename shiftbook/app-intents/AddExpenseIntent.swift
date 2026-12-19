import AppIntents
internal import ExpoAppIntents

/// "Add expense" action for Shortcuts. Meant for the Wallet / Transaction personal automation:
/// map Amount, Merchant and Card from the Shortcut Input. Runs without opening the app; the
/// expense is queued natively and filed into a category the next time Shiftbook opens.
struct AddExpenseIntent: AppIntent {
  static let title: LocalizedStringResource = "Add Expense"
  static let description = IntentDescription(
    "Records a payment in Shiftbook. Use it in a Wallet (Transaction) automation: Amount, Merchant and Card from the Shortcut Input."
  )
  static let openAppWhenRun: Bool = false

  @Parameter(title: "Amount")
  var amount: Double

  @Parameter(title: "Merchant", default: "")
  var merchant: String

  @Parameter(title: "Card")
  var card: String?

  static var parameterSummary: some ParameterSummary {
    Summary("Add \(\.$amount) at \(\.$merchant)") {
      \.$card
    }
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    var params: AppIntentParams = [
      "amount": .double(abs(amount)),
      "merchant": .string(merchant),
      "ts": .double(Date().timeIntervalSince1970 * 1000),
    ]
    if let card = card, !card.isEmpty { params["card"] = .string(card) }
    await AppIntentDispatcher.shared.dispatch(name: "addExpense", params: params)
    let shown = String(format: "%.2f", abs(amount))
    return .result(dialog: "Shiftbook: \(shown) \(merchant)")
  }
}

/// Same, but for money coming in (refunds, transfers).
struct AddIncomeIntent: AppIntent {
  static let title: LocalizedStringResource = "Add Income"
  static let description = IntentDescription("Records incoming money in Shiftbook.")
  static let openAppWhenRun: Bool = false

  @Parameter(title: "Amount")
  var amount: Double

  @Parameter(title: "From", default: "")
  var merchant: String

  static var parameterSummary: some ParameterSummary {
    Summary("Add income \(\.$amount) from \(\.$merchant)")
  }

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    await AppIntentDispatcher.shared.dispatch(name: "addIncome", params: [
      "amount": .double(abs(amount)),
      "merchant": .string(merchant),
      "ts": .double(Date().timeIntervalSince1970 * 1000),
    ])
    let shown = String(format: "%.2f", abs(amount))
    return .result(dialog: "Shiftbook: +\(shown) \(merchant)")
  }
}
