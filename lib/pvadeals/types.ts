export type Service = {
  /** PvaDeals service ID (`_id` from /v3/api/services/all). */
  pid: string;
  name: string;
  /** STR price in USD from PvaDeals. */
  cost?: number;
  /** Live STR number stock from PvaDeals (`STRstock`). */
  strStock?: number;
};
