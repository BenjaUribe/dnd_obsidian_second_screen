"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.VaultWatcher = void 0;
const chokidar_1 = __importDefault(require("chokidar"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const parser_1 = require("./parser");
class VaultWatcher {
    vaultPath;
    activeCampaign;
    watcher = null;
    currentState;
    listeners = new Set();
    debounceTimer = null;
    constructor(vaultPath, initialCampaign) {
        this.vaultPath = vaultPath;
        this.activeCampaign = initialCampaign;
        this.currentState = (0, parser_1.parseVault)(this.vaultPath, this.activeCampaign);
        this.activeCampaign = this.currentState.activeCampaign;
    }
    getState(campaign) {
        const requested = campaign?.trim();
        if (requested && requested !== this.currentState.activeCampaign) {
            return this.setActiveCampaign(requested);
        }
        return this.currentState;
    }
    getActiveCampaign() {
        return this.currentState.activeCampaign;
    }
    setActiveCampaign(campaign) {
        const requested = campaign?.trim();
        if (requested) {
            this.activeCampaign = requested;
        }
        return this.refresh('campaign-switch');
    }
    refresh(changedFile, campaign) {
        try {
            const targetCampaign = campaign?.trim() || this.activeCampaign;
            const nextState = (0, parser_1.parseVault)(this.vaultPath, targetCampaign, changedFile);
            this.currentState = nextState;
            this.activeCampaign = nextState.activeCampaign;
            return this.currentState;
        }
        catch (err) {
            console.error(`[Watcher] Error al parsear bóveda (${changedFile ?? 'manual'}); conservando último estado válido:`, err);
            return this.currentState;
        }
    }
    onUpdate(cb) {
        this.listeners.add(cb);
        return () => {
            this.listeners.delete(cb);
        };
    }
    start() {
        if (this.watcher)
            return;
        console.log(`[Watcher] Observando bóveda en modo lectura: ${this.vaultPath}`);
        this.watcher = chokidar_1.default.watch(this.vaultPath, {
            ignored: [
                /(^|[\/\\])\../, // Ignorar dotfiles como .obsidian
                /node_modules/,
            ],
            persistent: true,
            ignoreInitial: true,
            awaitWriteFinish: {
                stabilityThreshold: 150,
                pollInterval: 50,
            },
        });
        const handleFileEvent = (event, fullPath) => {
            if (!fullPath.toLowerCase().endsWith('.md'))
                return;
            const relativePath = path_1.default.relative(this.vaultPath, fullPath).replace(/\\/g, '/');
            if (this.debounceTimer) {
                clearTimeout(this.debounceTimer);
            }
            this.debounceTimer = setTimeout(() => {
                try {
                    // Evitar lecturas transitorias si el archivo quedó momentáneamente vacío (0 bytes) durante una reescritura
                    if (event !== 'unlink') {
                        try {
                            const stat = fs_1.default.statSync(fullPath);
                            if (stat.size === 0) {
                                console.warn(`[Watcher] Archivo temporalmente vacío (${relativePath}); esperando escritura completa.`);
                                return;
                            }
                        }
                        catch {
                            return;
                        }
                    }
                    console.log(`[Watcher] Evento '${event}' detectado en: ${relativePath}`);
                    const nextState = this.refresh(relativePath);
                    for (const listener of this.listeners) {
                        listener(nextState, event, relativePath);
                    }
                }
                catch (err) {
                    console.error(`[Watcher] Error al re-parsear tras cambio en ${relativePath}:`, err);
                }
            }, 60);
        };
        const handleDirEvent = (event, fullPath) => {
            const relativePath = path_1.default.relative(this.vaultPath, fullPath).replace(/\\/g, '/');
            if (!/^Campa(ñ|n)as?\//i.test(relativePath))
                return;
            if (this.debounceTimer) {
                clearTimeout(this.debounceTimer);
            }
            this.debounceTimer = setTimeout(() => {
                try {
                    console.log(`[Watcher] Evento de carpeta '${event}' detectado en: ${relativePath}`);
                    const nextState = this.refresh(relativePath);
                    for (const listener of this.listeners) {
                        listener(nextState, event, relativePath);
                    }
                }
                catch (err) {
                    console.error(`[Watcher] Error al re-parsear tras cambio de carpeta en ${relativePath}:`, err);
                }
            }, 60);
        };
        this.watcher
            .on('add', (fp) => handleFileEvent('add', fp))
            .on('change', (fp) => handleFileEvent('change', fp))
            .on('unlink', (fp) => handleFileEvent('unlink', fp))
            .on('addDir', (fp) => handleDirEvent('addDir', fp))
            .on('unlinkDir', (fp) => handleDirEvent('unlinkDir', fp))
            .on('error', (err) => console.error('[Watcher] Error en chokidar:', err));
    }
    async stop() {
        if (this.watcher) {
            await this.watcher.close();
            this.watcher = null;
        }
    }
}
exports.VaultWatcher = VaultWatcher;
