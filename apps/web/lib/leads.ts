/** The leads list pane (layout) and the lead detail page are siblings; this keeps the list in step with edits. */
const EVENT = "crm:leads-changed";
export const notifyLeadsChanged = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
};
export const onLeadsChanged = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
