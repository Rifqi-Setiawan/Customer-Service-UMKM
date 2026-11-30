import { BuyerPage } from './buyer/BuyerPage.js';
import { SellerPage } from './seller/SellerPage.js';

export function App() {
  // Dashboard penjual punya kerangka sendiri (sidebar); halaman pembeli memakai topbar ini.
  if (window.location.pathname.startsWith('/penjual')) return <SellerPage />;
  return (
    <div className="app">
      <header className="topbar">
        <a href="/" className="brand">
          <span className="logo" aria-hidden="true">
            DM
          </span>
          Dapur Manis
        </a>
        <span className="demo-badge">Toko fiktif · demo</span>
        <nav>
          <a href="/penjual">Halaman penjual</a>
        </nav>
      </header>
      <BuyerPage />
    </div>
  );
}
