import { AppProvider, useApp } from "./app/state";
import { SheetProvider } from "./app/sheet";
import { useRoute } from "./app/router";
import { Gate } from "./app/Gate";
import { Shell } from "./app/Shell";
import { Dashboard } from "./screens/Dashboard";
import { ShiftLog } from "./screens/ShiftLog";
import { Deliveries } from "./screens/Deliveries";
import { Events } from "./screens/Events";
import { Debtors } from "./screens/Debtors";
import { Alerts } from "./screens/Alerts";
import { Reports } from "./screens/Reports";
import { Audit } from "./screens/Audit";
import { Team } from "./screens/Team";
import { EmptyState, PageHead } from "./components/ui";
import { UpdateBanner } from "./components/UpdateBanner";
import { IconGauge } from "./components/icons";

const SCREENS: { path: string; render: () => React.ReactElement }[] = [
  { path: "diesel", render: () => <ShiftLog /> },
  { path: "deliveries", render: () => <Deliveries /> },
  { path: "events", render: () => <Events /> },
  { path: "debtors", render: () => <Debtors /> },
  { path: "alerts", render: () => <Alerts /> },
  { path: "reports", render: () => <Reports /> },
  { path: "audit", render: () => <Audit /> },
  { path: "team", render: () => <Team /> },
];

function Screens() {
  const { user } = useApp();
  const route = useRoute();

  if (!user) return <Gate />;

  const top = route.segments[0] ?? "";
  const match = SCREENS.find((s) => s.path === top);

  return (
    <Shell>
      <UpdateBanner />
      {top === "" ? (
        <Dashboard />
      ) : match ? (
        match.render()
      ) : (
        <>
          <PageHead title="Page not found" lede={`There is nothing at #/${top} on this property.`} />
          <div className="panel panel-flush">
            <EmptyState
              title="That link does not go anywhere"
              body="The command view, shift log, deliveries, events, debtors, alerts, reports, audit trail and team screens are live. Check the navigation on the left."
              action={
                <a className="btn" href="#/">
                  <IconGauge size={14} /> Back to command view
                </a>
              }
            />
          </div>
        </>
      )}
    </Shell>
  );
}

export default function App() {
  return (
    <AppProvider>
      <SheetProvider>
        <Screens />
      </SheetProvider>
    </AppProvider>
  );
}
