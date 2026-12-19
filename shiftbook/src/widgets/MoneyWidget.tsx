// Android / web: no home screen widget yet.
export type MoneyWidgetProps = Record<string, unknown>;
const noop = { updateSnapshot: (_: MoneyWidgetProps) => {}, reload: () => {} };
export default noop;
