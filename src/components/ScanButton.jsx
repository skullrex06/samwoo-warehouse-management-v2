import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { recognizeImage } from "../ocr.js";
import { useFeedback } from "./Feedback.jsx";

// Picks a photo (camera on phones, file on desktop), runs OCR and returns the
// text through onText(text, file). Shows progress while reading.
export default function ScanButton({ label = "Scan", onText, className = "btn btn-secondary", size = 15 }) {
  const { notify } = useFeedback();
  const inputRef = useRef(null);
  const [progress, setProgress] = useState(null);

  async function handle(file) {
    if (!file) return;
    try {
      const text = await recognizeImage(file, setProgress);
      setProgress(null);
      if (!text.trim()) {
        notify("No text found. Try a sharper, well-lit photo taken straight on.", "error");
        return;
      }
      onText(text, file);
    } catch (error) {
      setProgress(null);
      notify(error.message, "error");
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => inputRef.current?.click()} disabled={Boolean(progress)}>
        {progress ? (
          <>
            <span className="spinner spinner-dark" />
            <span>
              {progress.label}
              {progress.progress > 0 && progress.progress < 1 ? ` ${Math.round(progress.progress * 100)}%` : ""}
            </span>
          </>
        ) : (
          <>
            <Camera size={size} /> {label}
          </>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          handle(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}
