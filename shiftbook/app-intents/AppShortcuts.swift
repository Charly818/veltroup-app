import AppIntents

struct ShiftbookShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: AddExpenseIntent(),
      phrases: ["Add expense in \(.applicationName)", "Record a payment in \(.applicationName)"],
      shortTitle: "Add Expense",
      systemImageName: "creditcard"
    )
    AppShortcut(
      intent: AddIncomeIntent(),
      phrases: ["Add income in \(.applicationName)"],
      shortTitle: "Add Income",
      systemImageName: "arrow.down.circle"
    )
  }
}
