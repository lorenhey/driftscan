/**
 * DriftScan - CliEmulator
 * In-browser interactive terminal emulating the 'driftscan' radio astronomy CLI.
 */

const CliEmulator = (() => {
  let outputElement = null;
  let inputElement = null;
  let appStateRef = null;
  let executeAction = null;

  const COMMAND_HISTORY = [];
  let historyIndex = -1;

  function init(outputEl, inputEl, appState, actionCallback) {
    outputElement = outputEl;
    inputElement = inputEl;
    appStateRef = appState;
    executeAction = actionCallback;

    printBanner();

    inputElement.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const cmd = inputElement.value.trim();
        if (cmd) {
          COMMAND_HISTORY.push(cmd);
          historyIndex = COMMAND_HISTORY.length;
          printLine(`$ ${cmd}`, 'text-emerald-400 font-bold');
          executeCommand(cmd);
          inputElement.value = '';
          scrollBottom();
        }
      } else if (e.key === 'ArrowUp') {
        if (historyIndex > 0) {
          historyIndex--;
          inputElement.value = COMMAND_HISTORY[historyIndex];
        }
      } else if (e.key === 'ArrowDown') {
        if (historyIndex < COMMAND_HISTORY.length - 1) {
          historyIndex++;
          inputElement.value = COMMAND_HISTORY[historyIndex];
        } else {
          historyIndex = COMMAND_HISTORY.length;
          inputElement.value = '';
        }
      }
    });
  }

  function printBanner() {
    printLine('DriftScan v2.0.0 — Radio Astronomy Transit Simulator & Beam Cross Workbench', 'text-cyan-400 font-bold');
    printLine('The telescope stays still. The sky does the scanning.\nEscribí "help" para ver comandos disponibles o "demo" para iniciar una simulación guiada.\n', 'text-slate-400');
  }

  function printLine(text, className = 'text-slate-200') {
    if (!outputElement) return;
    const div = document.createElement('div');
    div.className = className;
    div.textContent = text;
    outputElement.appendChild(div);
  }

  function scrollBottom() {
    if (outputElement) outputElement.scrollTop = outputElement.scrollHeight;
  }

  function executeCommand(rawInput) {
    const parts = rawInput.split(' ').filter(Boolean);
    let cmd = parts[0];
    let args = parts.slice(1);

    if (cmd === 'driftscan' && parts.length > 1) {
      cmd = parts[1];
      args = parts.slice(2);
    }

    switch (cmd) {
      case 'help':
        printLine('Comandos soportados:', 'text-amber-400 font-semibold');
        printLine('  driftscan plan               Calcula el tránsito de la fuente seleccionada.');
        printLine('  driftscan sim [target_id]    Genera una observación sintética de drift scan.');
        printLine('  driftscan fit                Ajusta continuo y perfil gaussiano en el ROI.');
        printLine('  driftscan catalog            Lista todas las radiofuentes del catálogo.');
        printLine('  driftscan sites              Lista los observatorios de radioastronomía.');
        printLine('  driftscan axis <elapsed|lst|ha|offset>  Cambia la unidad del eje horizontal.');
        printLine('  demo                         Ejecuta una secuencia guiada completa de demostración.');
        printLine('  clear                        Limpia la pantalla de la terminal.');
        break;

      case 'clear':
        if (outputElement) outputElement.innerHTML = '';
        break;

      case 'catalog':
        printLine('--- CATÁLOGO DE RADIOFUENTES ASTROFÍSICAS ---', 'text-cyan-400 font-bold');
        DriftCatalog.TARGETS.forEach(t => {
          printLine(`  [${t.id.padEnd(10)}] ${t.name.padEnd(35)} RA: ${t.ra.toFixed(2)}° | Dec: ${t.dec > 0 ? '+' : ''}${t.dec.toFixed(2)}° | S_1.4: ${t.flux1420} Jy`);
        });
        break;

      case 'sites':
        printLine('--- OBSERVATORIOS DE RADIOASTRONOMÍA ---', 'text-sky-400 font-bold');
        DriftCatalog.OBSERVATORIES.forEach(s => {
          printLine(`  [${s.id.padEnd(10)}] ${s.name.padEnd(45)} Lat: ${s.lat.toFixed(3)}° | Lon: ${s.lon.toFixed(3)}° | D: ${s.dishDiameterM}m`);
        });
        break;

      case 'plan':
        if (appStateRef && appStateRef.currentObservation) {
          const obs = appStateRef.currentObservation;
          printLine(`=== PLAN DE TRÁNSITO: ${obs.target.name} ===`, 'text-emerald-400 font-bold');
          printLine(`Observatorio:        ${obs.site.name} (Lat: ${obs.site.lat.toFixed(2)}°, Lon: ${obs.site.lon.toFixed(2)}°)`);
          printLine(`Apuntamiento óptimo: Alt: ${obs.pointing.alt.toFixed(1)}°, Az: ${obs.pointing.az.toFixed(1)}°`);
          printLine(`Época de Tránsito:   ${obs.transitDate.toISOString()} UTC`);
          printLine(`LMST de Tránsito:    ${(obs.target.ra / 15.0).toFixed(3)} h (${obs.target.ra.toFixed(2)}°)`);
          printLine(`Duración del cruce:  ${obs.transitDurationMin.toFixed(1)} minutos (a través de haz de ${obs.beamFwhmDeg.toFixed(1)}°)`);
        } else {
          printLine('No hay observación cargada actualmente.', 'text-rose-400');
        }
        break;

      case 'sim':
        let targetId = args[0] || 'cyg_a';
        let foundTarget = DriftCatalog.TARGETS.find(t => t.id === targetId || t.name.toLowerCase().includes(targetId.toLowerCase()));
        if (!foundTarget) foundTarget = DriftCatalog.TARGETS[0];

        printLine(`Iniciando simulación de drift-scan para ${foundTarget.name}...`, 'text-cyan-300');
        if (executeAction) executeAction('simulate_target', foundTarget.id);
        printLine(`Simulación generada exitosamente.`, 'text-emerald-400');
        break;

      case 'fit':
        printLine('Ejecutando ajuste de continuo y perfil gaussiano sobre la región...', 'text-amber-300');
        if (executeAction) executeAction('fit_all', null);
        break;

      case 'axis':
        const ax = args[0];
        if (['elapsed', 'lst', 'ha', 'offset'].includes(ax)) {
          if (executeAction) executeAction('switch_axis', ax);
          printLine(`Eje horizontal actualizado a: ${ax}`, 'text-emerald-400');
        } else {
          printLine('Eje inválido. Opciones válidas: elapsed, lst, ha, offset', 'text-rose-400');
        }
        break;

      case 'demo':
        printLine('=== INICIANDO SECUENCIA DEMO GUIADA DE DRIFTSCAN ===', 'text-amber-400 font-bold');
        printLine('Paso 1: Seleccionando radiogalaxia Cygnus A y antena IAR de 30m...', 'text-slate-300');
        if (executeAction) executeAction('load_benchmark', 'bench_cyg_iar');
        setTimeout(() => {
          printLine('Paso 2: Calculando tránsito de meridiano...', 'text-slate-300');
          executeCommand('plan');
          setTimeout(() => {
            printLine('Paso 3: Ajustando línea de base polinomial y desconvolución gaussiana...', 'text-slate-300');
            executeCommand('fit');
            printLine('Demostración completada. Podés explorar los ejes o cargar un archivo tabular.', 'text-emerald-400 font-semibold');
          }, 600);
        }, 500);
        break;

      default:
        printLine(`Comando no reconocido: "${cmd}". Escribí "help" para ver la lista de comandos.`, 'text-rose-400');
        break;
    }
  }

  return {
    init,
    printLine,
    executeCommand
  };
})();
