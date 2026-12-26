// Web: no home screen widget.
export type MoneyWidgetProps = Record<string, unknown>;
const noop = { updateSnapshot: (_: MoneyWidgetProps) => {}, reload: () => {} };
export default noop;
