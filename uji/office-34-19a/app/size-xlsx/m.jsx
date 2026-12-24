import { createRoot } from "react-dom/client";
import { XlsxViewer, useXlsxViewerController, setWasmSource } from "@extend-ai/react-xlsx";
import wasmUrl from "@extend-ai/react-xlsx/duke_sheets_wasm_bg.wasm?url";
setWasmSource(wasmUrl);
function App() { const controller = useXlsxViewerController({ file: new ArrayBuffer(0), readOnly: false }); return <XlsxViewer controller={controller} height="100%" />; }
createRoot(document.getElementById("r")).render(<App />);
