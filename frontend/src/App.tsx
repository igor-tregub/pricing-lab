import {
  ArrowLeftRight,
  BookOpen,
  ChartScatter,
  Euro,
  FlaskConical,
  RefreshCw,
  SlidersHorizontal,
  User,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { Navigate, NavLink, Outlet, Route, Routes } from 'react-router'
import Clustering from './pages/Clustering'
import ComingSoon from './pages/ComingSoon'
import CustomerDetail from './pages/CustomerDetail'
import Customers from './pages/Customers'
import ExperimentEdit from './pages/ExperimentEdit'
import ExperimentGuide from './pages/ExperimentGuide'
import ExperimentReadout from './pages/ExperimentReadout'
import Experiments from './pages/Experiments'
import MarketModel from './pages/MarketModel'
import Pricing from './pages/Pricing'
import RegenerateData from './pages/RegenerateData'
import SegmentEdit from './pages/SegmentEdit'
import SegmentsDashboard from './pages/SegmentsDashboard'
import StyleGuide from './pages/StyleGuide'
import Transfers from './pages/Transfers'

/** The side panel, grouped by job (build decision D131, replacing D130): run tests, set prices and the market, look at
 * the data. The guides sit in the footer. Items carry an icon and headers don't, so headers read as labels (D138). */
const NAV: { title: string; items: { to: string; label: string; icon: LucideIcon }[] }[] = [
  {
    title: 'Test',
    items: [
      { to: '/segments', label: 'Segments', icon: UsersRound },
      { to: '/clustering', label: 'Clustering', icon: ChartScatter },
      { to: '/experiments', label: 'Experiments', icon: FlaskConical },
    ],
  },
  {
    title: 'Configure',
    items: [
      { to: '/pricing', label: 'Pricing', icon: Euro },
      { to: '/market', label: 'Market model', icon: SlidersHorizontal },
    ],
  },
  {
    title: 'Data',
    items: [
      { to: '/customers', label: 'Customers', icon: User },
      { to: '/transfers', label: 'Transfers', icon: ArrowLeftRight },
      { to: '/regenerate', label: 'Regenerate data', icon: RefreshCw },
    ],
  },
]

const navItem = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2.5 rounded-control px-3 py-2.5 text-body ${
    isActive ? 'bg-primary-tint font-semibold text-primary-hover' : 'font-medium text-ink-muted hover:bg-canvas hover:text-ink'
  }`

function Shell() {
  return (
    <div className="flex min-h-screen flex-wrap">
      <nav aria-label="Main" className="flex max-w-full flex-[1_1_200px] flex-col gap-1 border-r border-line bg-surface px-4 py-6">
        <div className="px-3 pb-4 text-[15px] font-bold">Pricing Lab</div>
        {NAV.map((group) => (
          <div key={group.title} role="group" aria-label={group.title} className="flex flex-col gap-1 pb-4">
            <div className="label px-3 pb-1 text-ink-subtle" aria-hidden="true">
              {group.title}
            </div>
            {group.items.map((item) => (
              <NavLink key={item.to} to={item.to} className={navItem}>
                <item.icon size={16} aria-hidden="true" className="shrink-0" />
                {item.label}
              </NavLink>
            ))}
          </div>
        ))}
        <div className="mt-auto flex flex-col gap-1 border-t border-line pt-4">
          <NavLink to="/guide" className={navItem}>
            <BookOpen size={16} aria-hidden="true" className="shrink-0" />
            Experiment guide
          </NavLink>
          <NavLink to="/ui" className="px-3 pt-2 text-small text-ink-subtle hover:text-ink">
            Style guide
          </NavLink>
        </div>
      </nav>
      <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-6 p-8">
        <Outlet />
      </main>
    </div>
  )
}

export default function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Navigate to="/experiments" replace />} />
        <Route path="customers" element={<Customers />} />
        <Route path="customers/:id" element={<CustomerDetail />} />
        <Route path="transfers" element={<Transfers />} />
        <Route path="pricing" element={<Pricing />} />
        <Route path="segments" element={<SegmentsDashboard />} />
        <Route path="segments/new" element={<SegmentEdit />} />
        <Route path="segments/:id" element={<SegmentEdit key="edit" />} />
        <Route path="clustering" element={<Clustering />} />
        <Route path="experiments" element={<Experiments />} />
        <Route path="experiments/new" element={<ExperimentEdit />} />
        <Route path="experiments/:id/edit" element={<ExperimentEdit key="edit" />} />
        <Route path="experiments/:id" element={<ExperimentReadout />} />
        <Route path="guide" element={<ExperimentGuide />} />
        <Route path="market" element={<MarketModel />} />
        <Route path="regenerate" element={<RegenerateData />} />
        <Route path="ui" element={<StyleGuide />} />
        <Route path="*" element={<ComingSoon title="Page not found" />} />
      </Route>
    </Routes>
  )
}
