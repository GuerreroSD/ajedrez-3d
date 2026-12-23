import './style.css';
import { createBoard } from './scene/board';
import { createStage } from './scene/stage';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const stage = createStage(canvas);
stage.scene.add(createBoard());
stage.start();
