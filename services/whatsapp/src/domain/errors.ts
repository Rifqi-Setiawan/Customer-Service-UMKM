/** Penolakan dari service lain yang pesannya aman dan berguna untuk diteruskan ke pembeli. */
export class Rejected extends Error {
  override readonly name = 'Rejected';
}
