import { Mesh } from "three";
import { VisualComponent } from "../../components/core/VisualComponent";
import type { Placement } from "../../components/core/VisualComponent";
import {
  diagramSurface,
  materialOpacity,
} from "../../components/core/VisualAssets";
import type { VisualAssets } from "../../components/core/VisualAssets";
import { Typography } from "../../primitives/Typography";
import { SIGNAL } from "../../config/visualTokens";
import type { Signal } from "../../config/visualTokens";
import { PALETTE } from "../../config/palette";
interface TileState extends Placement {
  text: string;
  signal?: Signal;
  filled?: boolean;
}
export class Tile extends VisualComponent<TileState> {
  private readonly border = this.resources.use(diagramSurface(SIGNAL.inactive));
  private readonly face = this.resources.use(diagramSurface("#152032"));
  private readonly label: Typography;

  constructor(
    assets: VisualAssets,
    width: number,
    height: number,
    sizePx: number,
  ) {
    super(assets);
    const back = new Mesh(
      this.resources.use(assets.rounded(width, height, 0.075, 0.045)),
      this.border,
    );
    const front = new Mesh(
      this.resources.use(
        assets.rounded(width - 0.035, height - 0.035, 0.05, 0.035),
      ),
      this.face,
    );
    front.position.z = 0.045;
    this.label = this.resources.use(new Typography({ style: "label", sizePx }));
    this.label.object.position.z = 0.12;
    this.object.add(back, front, this.label.object);
  }
  async evaluate(state: TileState) {
    const opacity = this.place(state);
    this.border.color.set(SIGNAL[state.signal ?? "inactive"]);
    materialOpacity(this.border, opacity);
    materialOpacity(this.face, opacity);
    this.face.color.set(state.filled ? "#183C39" : "#152032");
    this.label.setColor(
      state.signal ? SIGNAL[state.signal] : PALETTE.textPrimary,
    );
    this.label.setOpacity(opacity);
    await this.label.sync(state.text);
  }
}
