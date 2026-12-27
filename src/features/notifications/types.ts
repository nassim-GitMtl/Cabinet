export type OperationalNotificationKind =
  | "bookingRequests"
  | "receptionWaiting"
  | "followUpsDue"
  | "installmentsOverdue"
  | "whatsAppReplies"
  | "billingReady"
  | "invoicePaymentsDue"
  | "honorariaPayable"
  | "inventoryLow"
  | "inventoryExpiring"
  | "inventoryExpired"
  | "sterilizationPending"
  | "resultsToReview"
  | "notesToCosign"
  | "waitlistMatches";

export type OperationalNotification = {
  kind: OperationalNotificationKind;
  count: number;
  href: string;
  priority: "attention" | "urgent";
};
