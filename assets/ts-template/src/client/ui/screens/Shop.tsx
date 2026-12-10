import React, { useRef, useState } from "@rbxts/react";
import { Upgrade, UPGRADES, upgradeCost, UpgradeId } from "shared/config";
import { TEXT } from "shared/text";
import { playSfx } from "../../fx/sfx";
import { buyUpgrade, closeScreen, pushToast, useStore } from "../../store";
import { Button } from "../components/Button";
import { Icon, IconName } from "../components/Icon";
import { ProgressPips } from "../components/ProgressPips";
import { Text } from "../components/Text";
import { Window } from "../components/Window";
import { THEME } from "../theme";

const UPGRADE_ICONS: Record<UpgradeId, IconName> = {
	speed: "speed",
	jump: "jump",
	value: "value",
};

interface UpgradeRowProps {
	readonly upgrade: Upgrade;
	readonly coins: number;
	readonly level: number;
	readonly busy: boolean;
	readonly layoutOrder: number;
	readonly buttonRef?: React.RefObject<TextButton>;
}

function UpgradeRow({ upgrade, coins, level, busy, layoutOrder, buttonRef }: UpgradeRowProps) {
	const [shakeToken, setShakeToken] = useState(0);

	const isMax = level >= upgrade.maxLevel;
	const cost = isMax ? 0 : upgradeCost(upgrade, level);
	const canAfford = !isMax && coins >= cost;
	const copy = TEXT.upgrades[upgrade.id];

	const triggerShake = () => {
		setShakeToken((n) => n + 1);
	};

	const handlePress = () => {
		if (isMax || busy) {
			return;
		}
		if (!canAfford) {
			playSfx("error");
			triggerShake();
			pushToast("error", TEXT.notEnough);
			return;
		}
		task.spawn(() => {
			const res = buyUpgrade(upgrade.id);
			if (!res.ok) {
				triggerShake();
			}
		});
	};

	return (
		<frame
			LayoutOrder={layoutOrder}
			Size={new UDim2(1, 0, 0, 102)}
			BackgroundColor3={THEME.colors.panelAlt}
			BorderSizePixel={0}
		>
			<uicorner CornerRadius={new UDim(0, THEME.radii.lg)} />
			<uistroke
				Color={THEME.colors.ink}
				Thickness={THEME.stroke.thick}
				ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
			/>
			<uipadding
				PaddingLeft={new UDim(0, THEME.spacing.md)}
				PaddingRight={new UDim(0, THEME.spacing.md)}
				PaddingTop={new UDim(0, THEME.spacing.sm)}
				PaddingBottom={new UDim(0, THEME.spacing.sm)}
			/>

			{/* Upgrade icon tile */}
			<frame
				AnchorPoint={new Vector2(0, 0.5)}
				Position={new UDim2(0, 0, 0.5, 0)}
				Size={UDim2.fromOffset(60, 60)}
				BackgroundColor3={THEME.colors.panel}
				BorderSizePixel={0}
			>
				<uicorner CornerRadius={new UDim(0, THEME.radii.md)} />
				<uistroke
					Color={THEME.colors.ink}
					Thickness={THEME.stroke.thick}
					ApplyStrokeMode={Enum.ApplyStrokeMode.Border}
				/>
				<Icon
					name={UPGRADE_ICONS[upgrade.id]}
					size={36}
					color={THEME.colors.ink}
					anchorPoint={new Vector2(0.5, 0.5)}
					position={UDim2.fromScale(0.5, 0.5)}
				/>
			</frame>

			{/* Middle info: name, description, level pips */}
			<frame
				Position={UDim2.fromOffset(74, 0)}
				Size={new UDim2(1, -220, 1, 0)}
				BackgroundTransparency={1}
			>
				<uilistlayout
					FillDirection={Enum.FillDirection.Vertical}
					VerticalAlignment={Enum.VerticalAlignment.Center}
					Padding={new UDim(0, 3)}
					SortOrder={Enum.SortOrder.LayoutOrder}
				/>
				<Text
					text={copy.name}
					variant="heading"
					size={20}
					color={THEME.colors.ink}
					layoutOrder={1}
				/>
				<Text
					text={copy.description}
					variant="body"
					size={15}
					color={THEME.colors.mutedText}
					layoutOrder={2}
				/>
				<frame
					LayoutOrder={3}
					Size={new UDim2(1, 0, 0, 18)}
					BackgroundTransparency={1}
				>
					<uilistlayout
						FillDirection={Enum.FillDirection.Horizontal}
						VerticalAlignment={Enum.VerticalAlignment.Center}
						Padding={new UDim(0, THEME.spacing.sm)}
						SortOrder={Enum.SortOrder.LayoutOrder}
					/>
					<Text
						text={`${TEXT.level} ${level}/${upgrade.maxLevel}`}
						variant="caption"
						size={13}
						color={THEME.colors.ink}
						layoutOrder={1}
					/>
				</frame>
				<ProgressPips current={level} max={upgrade.maxLevel} layoutOrder={4} />
			</frame>

			{/* Right purchase or Max button */}
			<Button
				text={isMax ? TEXT.max : undefined}
				price={isMax ? undefined : cost}
				variant={isMax ? "success" : canAfford ? "primary" : "muted"}
				disabled={isMax}
				busy={busy}
				pressSound={canAfford ? "click" : "none"}
				shakeToken={shakeToken}
				size={UDim2.fromOffset(136, THEME.minTouchSize + THEME.lip.button)}
				anchorPoint={new Vector2(1, 0.5)}
				position={new UDim2(1, 0, 0.5, 0)}
				buttonRef={buttonRef}
				onPress={handlePress}
			/>
		</frame>
	);
}

/** Upgrades shop modal. State always reflects the server's answer. */
export function Shop() {
	const open = useStore((s) => s.openScreen === "shop");
	const coins = useStore((s) => (s.player !== undefined ? s.player.coins : 0));
	const upgrades = useStore((s) => (s.player !== undefined ? s.player.upgrades : undefined));
	const busyUpgrades = useStore((s) => s.busyUpgrades);

	const firstButtonRef = useRef<TextButton>(undefined);

	// Pick the first non-maxed upgrade as initial gamepad focus so it's immediately actionable.
	let focusId: UpgradeId | undefined;
	if (upgrades !== undefined) {
		for (const u of UPGRADES) {
			if (upgrades[u.id] < u.maxLevel) {
				focusId = u.id;
				break;
			}
		}
	}

	return (
		<Window
			open={open}
			title={TEXT.shop}
			icon="arrowUp"
			groupName="Shop"
			width={580}
			maxHeight={460}
			initialFocusRef={focusId !== undefined ? firstButtonRef : undefined}
			onClose={closeScreen}
		>
			{UPGRADES.map((upgrade, index) => (
				<UpgradeRow
					key={upgrade.id}
					upgrade={upgrade}
					coins={coins}
					level={upgrades !== undefined ? upgrades[upgrade.id] : 0}
					busy={busyUpgrades[upgrade.id]}
					layoutOrder={index + 1}
					buttonRef={upgrade.id === focusId ? firstButtonRef : undefined}
				/>
			))}
		</Window>
	);
}
