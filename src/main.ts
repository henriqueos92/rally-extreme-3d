import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/700-italic.css';
import '@fontsource/barlow-condensed/800-italic.css';
import './ui/styles.css';
import { Game } from './core/game';

const game = new Game();
if (import.meta.env.DEV) (window as any).game = game;
game.init().catch((e) => { console.error(e); game.ui.fatal('Algo deu errado ao abrir o jogo. Recarregue a página.'); });
