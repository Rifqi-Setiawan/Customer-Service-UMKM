import { BuyerPage } from './buyer/BuyerPage.js';
import { SellerPage } from './seller/SellerPage.js';

export function App() {
  const seller = window.location.pathname.startsWith('/penjual');
  return (
    <div className="app">
      <header className="topbar">
        <a href="/" className="brand">
          Dapur Manis
        </a>
        <span className="demo-badge">Toko fiktif · demo</span>
        <nav>
          <a href={seller ? '/' : '/penjual'}>{seller ? 'Halaman pembeli' : 'Halaman penjual'}</a>
        </nav>
      </header>
      {seller ? <SellerPage /> : <BuyerPage />}
    </div>
  );
}
