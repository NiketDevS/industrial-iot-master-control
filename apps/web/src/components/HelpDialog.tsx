import { ShieldCheck, Waves, Wifi } from "lucide-react";
import { ModalDialog } from "./Dialog";

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <ModalDialog
      titleId="help-dialog-title"
      title="Operations & telemetry reference"
      subtitle="How Airgrid Master Control separates connection state, sensor health, and telemetry."
      className="help-dialog"
      onClose={onClose}
    >
      <div className="help-sections">
        <div className="help-block">
          <div className="help-icon" aria-hidden="true">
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
          <div className="help-icon" aria-hidden="true">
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
          <div className="help-icon" aria-hidden="true">
            <ShieldCheck size={16} />
          </div>
          <div>
            <strong>Map & keyboard tips</strong>
            <p>
              Only administrator-configured coordinates appear on the station map. Hover, Tab, or tap any marker to
              inspect live details, press Esc to close the card, or open full telemetry history.
            </p>
          </div>
        </div>
      </div>

      <div className="dialog-actions">
        <button type="button" className="button button-primary" onClick={onClose}>
          Got it
        </button>
      </div>
    </ModalDialog>
  );
}

export default HelpDialog;
