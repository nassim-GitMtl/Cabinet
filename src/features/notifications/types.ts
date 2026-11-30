export type OperationalNotificationKind =
  | "bookingRequests"
  | "receptionWaiting"
  | "followUpsDue"
  | "whatsAppReplies"
  | "billingReady"
  | "invoicePaymentsDue"
  | "honorariaPayable"
  | "inventoryLow"
  | "inventoryExpiring"
  | "inventoryExpired"
  | "sterilizationPending"
  | "waitlistMatches";

export type OperationalNotification = {
  kind: OperationalNotificationKind;
  count: number;
  href: string;
  priority: "attention" | "urgent";
};
