export type SettlementStatus = 'pending' | 'approved' | 'rejected' | 'paid';
export type PartnerSettlement = {
  id: string; partnerId: string; partnerName: string; requestReference: string; amountPiasters: number; status: SettlementStatus;
  requestedAt: string; reviewedAt: string | null; paymentReference: string | null; paidAt: string | null;
};
export type PartnerBalance = {
  partnerId: string; name: string; earnedPiasters: number; reservedPiasters: number;
  paidPiasters: number; availablePiasters: number;
};
export type PartnerSettlementLedger = { balances: PartnerBalance[]; settlements: PartnerSettlement[] };
export type SettlementCommand = {
  operation: 'request' | 'approve' | 'reject' | 'pay'; partnerId: string; id?: string;
  amount?: string; requestReference?: string; paymentReference?: string;
};
