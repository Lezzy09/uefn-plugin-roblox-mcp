import React from "@rbxts/react";
import { Hud } from "./Hud";
import { Loading } from "./Loading";
import { Settings } from "./Settings";
import { Shop } from "./Shop";
import { Toasts } from "./Toasts";

export function App() {
	return (
		<React.Fragment>
			<Hud />
			<Shop />
			<Settings />
			<Toasts />
			<Loading />
		</React.Fragment>
	);
}
