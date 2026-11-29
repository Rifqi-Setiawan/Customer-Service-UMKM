export interface SellerIdentity {
  role: 'owner' | 'demo';
  /** Pembeli di browser yang sama; dipakai untuk membatasi akun demo. */
  buyerId: string | null;
}

export type SellerPermission =
  { type: 'edit_products' } | { type: 'handle_buyer'; buyerId: string };

/**
 * Akun demo boleh dicoba siapa saja, jadi hanya boleh menyentuh data pembeli dari browser yang
 * sama dan tidak boleh mengubah produk.
 */
export function can(seller: SellerIdentity, permission: SellerPermission): boolean {
  if (seller.role === 'owner') return true;
  if (permission.type === 'edit_products') return false;
  return seller.buyerId !== null && seller.buyerId === permission.buyerId;
}
