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
import SegmentEdit from './pages/SegmentEdit'
import SegmentsDashboard from './pages/SegmentsDashboard'
import StyleGuide from './pages/StyleGuide'
import Transfers from './pages/Transfers'

/** The side panel's two groups (build decision D130): the experiment workflow first, then the data behind it. */
const NAV: { title: string; items: { to: string; label: string }[] }[] = [
  {
    title: 'Experiment',
    items: [
      { to: '/segments', label: 'Segments' },
      { to: '/clustering', label: 'Clustering' },
      { to: '/experiments', label: 'Experiments' },
      { to: '/guide', label: 'Experiment guide' },
      { to: '/market', label: 'Market model' },
    ],
  },
  {
    title: 'Data',
    items: [
      { to: '/customers', label: 'Customers' },
      { to: '/transfers', label: 'Transfers' },
      { to: '/pricing', label: 'Pricing' },
    ],
  },
]

function Shell() {
  return (
    <div className="flex min-h-screen flex-wrap">
      <nav aria-label="Main" className="flex max-w-full flex-[1_1_200px] flex-col gap-1 border-r border-line bg-surface px-4 py-6">
        <div className="px-3 pb-4 text-[15px] font-bold">Pricing Lab</div>
        {NAV.map((group) => (
          <div key={group.title} role="group" aria-label={group.title} className="flex flex-col gap-1 pb-4">
            <div className="label px-3 pb-1" aria-hidden="true">
              {group.title}
            </div>
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `block rounded-control px-3 py-2.5 text-body ${
                    isActive ? 'bg-primary-tint font-semibold text-primary-hover' : 'font-medium text-ink-muted hover:bg-canvas hover:text-ink'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        ))}
        <NavLink to="/ui" className="mt-auto px-3 pt-6 text-small text-ink-subtle hover:text-ink">
          Style guide
        </NavLink>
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
        <Route path="ui" element={<StyleGuide />} />
        <Route path="*" element={<ComingSoon title="Page not found" />} />
      </Route>
    </Routes>
  )
}
