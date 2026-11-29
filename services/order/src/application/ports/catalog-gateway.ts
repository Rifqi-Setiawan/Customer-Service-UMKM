import type { Availability, ReserveRequest, ReserveResponse } from '@toko/contracts';

/** Tidak jelas apa yang terjadi di catalog: aman diulang dengan permintaan yang sama. */
export class CatalogUnavailable extends Error {
  override readonly name = 'CatalogUnavailable';
}

/** catalog menjawab tegas tidak: mengulang tidak akan mengubah hasilnya. */
export class CatalogRejected extends Error {
  override readonly name = 'CatalogRejected';
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface CatalogGateway {
  availability(date: string): Promise<Availability>;
  reserve(request: ReserveRequest): Promise<ReserveResponse['outcome']>;
}
