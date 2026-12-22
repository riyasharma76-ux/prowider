import Link from "next/link";
import Head from "next/head";
import { useRouter } from "next/router";
import { Waypoints, Send, LayoutDashboard, FlaskConical } from "lucide-react";
import "../styles.css";
const tabs = [
  ["/request-service", "Request service", Send],
  ["/dashboard", "Dashboard", LayoutDashboard],
  ["/test-tools", "Test tools", FlaskConical],
];
export default function App({ Component, pageProps }) {
  const { pathname } = useRouter();
  return (
    <>
      <Head>
        <title>
          {(tabs.find((t) => t[0] === pathname)?.[1] || "Home") + " · Prowider"}
        </title>
      </Head>
      <header>
        <nav>
          <Link className="brand" href="/request-service">
            <Waypoints size={31} />
            Prowider
          </Link>
          <div className="tabs">
            {tabs.map(([path, name, Icon]) => (
              <Link
                key={path}
                className={path === pathname ? "selected" : ""}
                href={path}
              >
                <Icon size={17} />
                {name}
              </Link>
            ))}
          </div>
        </nav>
      </header>
      <main>
        <Component {...pageProps} />
      </main>
    </>
  );
}
