"""
Interfaz gráfica principal de DriftScan / Main desktop graphical interface for DriftScan.
"""

import sys
import numpy as np
from PySide6.QtWidgets import (
    QApplication, QMainWindow, QVBoxLayout, HttpWidget, QWidget,
    QHBoxLayout, QPushButton, QComboBox, QLabel, QFileDialog, QSplitter
)
from PySide6.QtCore import Qt
import pyqtgraph as pg

from astropy.time import Time
from driftscan.io.readers import CSVReader
from driftscan.core import DriftObservation, TransitPlanner

_GUI_TEXT = {
    "es": {
        "title": "DriftScan — Visor de tránsitos",
        "open_csv": "Abrir CSV",
        "x_axis": "Eje X:",
        "no_obs": "Ninguna observación cargada.",
        "signal": "Señal",
        "elapsed_label": "Tiempo transcurrido (s)",
        "unix_label": "Tiempo Unix",
        "load_demo": "Cargar demo",
        "dialog_title": "Abrir observación",
        "dialog_filter": "Archivos CSV (*.csv);;Todos los archivos (*)",
        "loaded": "Cargado: {path}\nMuestras: {n}",
        "error": "Error: {err}",
        "demo_loaded": "Demo cargado (Cas A)\nMuestras: {n}\nAmplitud: {amp:.2f}",
        "axis_error": "Error de eje: {err}",
        "cursor_title": "X: {x:.2f} | Señal: {sig:.3f} | UTC: {utc}",
    },
    "en": {
        "title": "DriftScan — Transit Viewer",
        "open_csv": "Open CSV",
        "x_axis": "X axis:",
        "no_obs": "No observation loaded.",
        "signal": "Signal",
        "elapsed_label": "Elapsed time (s)",
        "unix_label": "Unix time",
        "load_demo": "Load demo",
        "dialog_title": "Open observation",
        "dialog_filter": "CSV Files (*.csv);;All Files (*)",
        "loaded": "Loaded: {path}\nSamples: {n}",
        "error": "Error: {err}",
        "demo_loaded": "Demo loaded (Cas A)\nSamples: {n}\nAmplitude: {amp:.2f}",
        "axis_error": "Axis error: {err}",
        "cursor_title": "X: {x:.2f} | Signal: {sig:.3f} | UTC: {utc}",
    },
}


class DriftScanGUI(QMainWindow):
    def __init__(self, lang: str = "es"):
        super().__init__()
        self.lang = "en" if str(lang).lower().startswith("en") else "es"
        self.resize(1000, 600)

        self.obs: DriftObservation | None = None
        self._info_state: tuple[str, dict] = ("no_obs", {})

        # UI Setup
        main_widget = QWidget()
        self.setCentralWidget(main_widget)

        layout = QHBoxLayout(main_widget)

        # Left Panel (Controls)
        left_panel = QWidget()
        left_layout = QVBoxLayout(left_panel)
        left_layout.setAlignment(Qt.AlignmentFlag.AlignTop)

        # Language switcher (ES / EN)
        lang_row = QHBoxLayout()
        self.btn_lang_es = QPushButton("ES")
        self.btn_lang_es.setCheckable(True)
        self.btn_lang_es.clicked.connect(lambda: self.set_language("es"))
        self.btn_lang_en = QPushButton("EN")
        self.btn_lang_en.setCheckable(True)
        self.btn_lang_en.clicked.connect(lambda: self.set_language("en"))
        lang_row.addWidget(self.btn_lang_es)
        lang_row.addWidget(self.btn_lang_en)
        left_layout.addLayout(lang_row)

        self.btn_open = QPushButton()
        self.btn_open.clicked.connect(self.open_file)
        left_layout.addWidget(self.btn_open)

        self.lbl_x_axis = QLabel()
        left_layout.addWidget(self.lbl_x_axis)
        self.combo_x = QComboBox()
        self.combo_x.addItems(["elapsed", "utc", "lst", "angular_offset"])
        self.combo_x.currentTextChanged.connect(self.update_plot)
        left_layout.addWidget(self.combo_x)

        self.lbl_info = QLabel()
        self.lbl_info.setWordWrap(True)
        left_layout.addWidget(self.lbl_info)

        # Right Panel (Plot)
        self.plot_widget = pg.PlotWidget()
        self.plot_widget.setBackground('w')
        self.plot_item = self.plot_widget.getPlotItem()

        self.curve = self.plot_item.plot(pen=pg.mkPen('b', width=2))
        self.baseline_curve = self.plot_item.plot(pen=pg.mkPen('r', width=2, style=Qt.PenStyle.DashLine))
        self.fit_curve = self.plot_item.plot(pen=pg.mkPen('g', width=2))

        # Crosshair
        self.vLine = pg.InfiniteLine(angle=90, movable=False)
        self.hLine = pg.InfiniteLine(angle=0, movable=False)
        self.plot_item.addItem(self.vLine, ignoreBounds=True)
        self.plot_item.addItem(self.hLine, ignoreBounds=True)

        self.proxy = pg.SignalProxy(self.plot_item.scene().sigMouseMoved, rateLimit=60, slot=self.mouseMoved)

        splitter = QSplitter(Qt.Orientation.Horizontal)
        splitter.addWidget(left_panel)
        splitter.addWidget(self.plot_widget)
        splitter.setStretchFactor(1, 4)

        layout.addWidget(splitter)

        # Demo button
        self.btn_demo = QPushButton()
        self.btn_demo.clicked.connect(self.load_demo)
        left_layout.addWidget(self.btn_demo)

        self.set_language(self.lang)

    def _tr(self, key: str, **kwargs) -> str:
        text = _GUI_TEXT.get(self.lang, _GUI_TEXT["es"])[key]
        return text.format(**kwargs) if kwargs else text

    def set_language(self, lang: str):
        self.lang = "en" if str(lang).lower().startswith("en") else "es"
        self.btn_lang_es.setChecked(self.lang == "es")
        self.btn_lang_en.setChecked(self.lang == "en")
        self.setWindowTitle(self._tr("title"))
        self.btn_open.setText(self._tr("open_csv"))
        self.lbl_x_axis.setText(self._tr("x_axis"))
        self.btn_demo.setText(self._tr("load_demo"))
        self.plot_item.setLabel('left', self._tr("signal"))
        key, kwargs = self._info_state
        self.lbl_info.setText(self._tr(key, **kwargs))
        if self.obs is not None:
            self.update_plot()
        else:
            self.plot_item.setLabel('bottom', self._tr("elapsed_label"))

    def open_file(self):
        filepath, _ = QFileDialog.getOpenFileName(
            self, self._tr("dialog_title"), "", self._tr("dialog_filter")
        )
        if filepath:
            try:
                self.obs = CSVReader.read(filepath)
                self._info_state = ("loaded", {"path": filepath, "n": len(self.obs.timestamps)})
                self.lbl_info.setText(self._tr(*self._info_state[:1], **self._info_state[1]))
                self.update_plot()
            except Exception as e:
                self._info_state = ("error", {"err": e})
                self.lbl_info.setText(self._tr("error", err=e))

    def load_demo(self):
        import astropy.units as u
        from astropy.coordinates import EarthLocation
        from driftscan.core import default_catalog, MeridianTransit
        from driftscan.demo.synthetic import generate_meridian_transit

        location = EarthLocation(lat=34.07*u.deg, lon=-107.61*u.deg)
        t_target = default_catalog.get("Cas A")

        from driftscan.core import TransitPlanner
        planner = TransitPlanner(location, MeridianTransit(alt=65.27, az=0.0))
        res = planner.closest_approach(t_target, (Time("2023-09-14T00:00:00"), Time("2023-09-15T00:00:00")))
        t0 = res['time_utc'] - 3600 * u.s

        self.obs = generate_meridian_transit(location, t_target, t0, duration_sec=7200, beam_fwhm_deg=2.5, alt=65.27)
        self.obs.fit_baseline([(0, 1000), (6000, 7200)], method='constant')
        self.obs.fit_transit(p0=[1.0, 3600.0, 500.0])

        self._info_state = ("demo_loaded", {"n": len(self.obs.timestamps), "amp": self.obs.transit_popt[0]})
        self.lbl_info.setText(self._tr("demo_loaded", **self._info_state[1]))
        self.update_plot()

    def update_plot(self):
        if not self.obs:
            return

        axis_type = self.combo_x.currentText()

        try:
            x_data = self.obs.get_axis(axis_type)

            # UTC to elapsed conceptually for plotting if strings (pyqtgraph uses numbers)
            if axis_type == 'utc':
                x_data = self.obs.timestamps.unix
                self.plot_item.setLabel('bottom', self._tr("unix_label"))
            elif axis_type == 'elapsed':
                self.plot_item.setLabel('bottom', self._tr("elapsed_label"))
            else:
                self.plot_item.setLabel('bottom', axis_type)

            y_data = self.obs.signal
            self.curve.setData(x_data, y_data)

            if self.obs.baseline_coefs is not None:
                self.baseline_curve.setData(x_data, self.obs.get_baseline())

            if self.obs.transit_popt is not None:
                self.fit_curve.setData(x_data, self.obs.get_transit_fit())

        except Exception as e:
            self._info_state = ("axis_error", {"err": e})
            self.lbl_info.setText(self._tr("axis_error", err=e))

    def mouseMoved(self, evt):
        if not self.obs:
            return
        pos = evt[0]
        if self.plot_item.sceneBoundingRect().contains(pos):
            mousePoint = self.plot_item.vb.mapSceneToView(pos)
            self.vLine.setPos(mousePoint.x())
            self.hLine.setPos(mousePoint.y())
            axis_type = self.combo_x.currentText()
            try:
                x_data = self.obs.get_axis(axis_type)
                if axis_type == 'utc':
                    x_data = self.obs.timestamps.unix

                idx = (np.abs(x_data - mousePoint.x())).argmin()
                time_utc = self.obs.timestamps[idx].isot
                sig = self.obs.signal[idx]

                self.plot_widget.setTitle(
                    self._tr("cursor_title", x=mousePoint.x(), sig=sig, utc=time_utc)
                )
            except Exception:
                pass


def main(lang: str = "es"):
    app = QApplication(sys.argv)
    window = DriftScanGUI(lang=lang)
    window.show()
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
