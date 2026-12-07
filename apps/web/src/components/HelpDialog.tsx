import { ShieldCheck, Waves, Wifi, X } from "lucide-react";

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <section
        className="dialog help-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dialog-head">
          <div>
            <h2 id="help-dialog-title">Operations & telemetry reference</h2>
            <p>How Airgrid Master Control separates connection state, sensor health, and telemetry.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="help-sections">
          <div className="help-block">
            <div className="help-icon">
              <Wifi size={16} />
            </div>
            <div>
              <strong>Cloud state vs. serial state vs. freshness</strong>
              <p>
                Cloud state comes from retained MQTT status and Last Will messages. Serial state reflects the Edge
                host’s USB/serial connection to the sensor. Data freshness reflects how recently valid telemetry was
                captured.
              </p>
            </div>
          </div>

          <div className="help-block">
            <div className="help-icon">
              <Waves size={16} />
            </div>
            <div>
              <strong>Gas readings & UTC timestamps</strong>
              <p>
                Raw gas and baseline values preserve the Edge sensor readings without fabricated unit conversion. All
                captured and receipt timestamps are stored and presented in UTC.
              </p>
            </div>
          </div>

          <div className="help-block">
            <div className="help-icon">
              <ShieldCheck size={16} />
            </div>
            <div>
              <strong>Map & keyboard tips</strong>
              <p>
                Only administrator-configured coordinates appear on the station map. Hover or Tab to any marker to
                inspect live details, press Esc to close the card, or click to open full telemetry history.
              </p>
            </div>
          </div>
        </div>

        <div className="dialog-actions">
          <button type="button" className="button button-primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </section>
    </div>
  );
}
