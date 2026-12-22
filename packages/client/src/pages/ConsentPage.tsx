import { Link } from "react-router-dom";
import { buttonClass, cardClass } from "../components/ui/kit";

export function ConsentPage() {
  return (
    <div className={`${cardClass} mt-8 flex flex-col gap-4`}>
      <h1 className="text-title font-semibold tracking-tight">Authorize access</h1>
      <p className="text-body text-text-soft">
        MCP OAuth consent still runs on the website host. Open this app in a
        browser to approve Claude, ChatGPT, or Gemini.
      </p>
      <Link to="/diary/today" className={buttonClass()}>
        Back to diary
      </Link>
    </div>
  );
}
