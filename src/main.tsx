import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import Landing from './Landing';
import Phone from './Phone';
import './styles.css';

const Admin = lazy(() => import('./Admin'));
const Screen = lazy(() => import('./Screen'));
const Quick = lazy(() => import('./Quick'));
const at = (p: string) => location.pathname.startsWith(p);
// ลิงก์จาก QR มี ?e= จึงข้ามหน้าแรกไปเลือกชื่อได้เลย
const joining = new URLSearchParams(location.search).has('e');
const page = at('/admin') ? <Admin /> : at('/screen') ? <Screen /> : at('/quick') ? <Quick /> : joining ? <Phone /> : <Landing />;
createRoot(document.getElementById('root')!).render(<StrictMode><Suspense>{page}</Suspense></StrictMode>);
