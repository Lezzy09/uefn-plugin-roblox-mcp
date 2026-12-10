import React, { useEffect, useRef } from "@rbxts/react";
import { DEFAULT_STATE } from "shared/state";
import { TEXT } from "shared/text";
import { playSfx } from "../../fx/sfx";
import { closeScreen, flushSettings, updateSettings, useStore } from "../../store";
import { Slider } from "../components/Slider";
import { Toggle } from "../components/Toggle";
import { Window } from "../components/Window";
import { THEME } from "../theme";

/** Settings modal: live music/effects sliders + screen effects toggle. */
export function Settings() {
	const open = useStore((s) => s.openScreen === "settings");
	const settings = useStore((s) => (s.player !== undefined ? s.player.settings : DEFAULT_STATE.settings));

	const musicSliderRef = useRef<TextButton>(undefined);

	// Flush pending changes if the window closes or unmounts.
	useEffect(() => {
		if (!open) {
			flushSettings();
		}
		return () => {
			flushSettings();
		};
	}, [open]);

	return (
		<Window
			open={open}
			title={TEXT.settings}
			icon="gear"
			groupName="Settings"
			width={500}
			maxHeight={420}
			initialFocusRef={musicSliderRef}
			onClose={closeScreen}
		>
			<Slider
				label={TEXT.music}
				value={settings.music}
				fillColor={THEME.colors.sky}
				layoutOrder={1}
				buttonRef={musicSliderRef}
				onChange={(music) => updateSettings({ music })}
			/>

			<Slider
				label={TEXT.effects}
				value={settings.effects}
				fillColor={THEME.colors.sun}
				layoutOrder={2}
				onChange={(effects) => updateSettings({ effects })}
				onPreviewTick={() => playSfx("select")}
			/>

			<Toggle
				label={TEXT.motion}
				value={settings.motion}
				layoutOrder={3}
				onChange={(motion) => updateSettings({ motion })}
			/>
		</Window>
	);
}
