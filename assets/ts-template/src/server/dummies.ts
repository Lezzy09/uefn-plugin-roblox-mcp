import { Players, Workspace } from "@rbxts/services";
import { TRAINING } from "shared/config";
import { setGuard } from "./guard";

/** Training dummies: stand in front of the spawn, take hits, come back when they die or are pushed away. */

const SPACING = 12;
const DISTANCE = 26;

function spawnFrame(): CFrame {
	const spawn = Workspace.FindFirstChildWhichIsA("SpawnLocation", true);
	return spawn !== undefined ? spawn.CFrame : new CFrame(0, 3, 0);
}

function build(index: number): Model {
	const look = new Instance("HumanoidDescription");
	const grey = Color3.fromRGB(196, 190, 178);
	look.HeadColor = grey;
	look.LeftArmColor = grey;
	look.RightArmColor = grey;
	look.TorsoColor = Color3.fromRGB(150, 62, 52);
	look.LeftLegColor = Color3.fromRGB(70, 66, 74);
	look.RightLegColor = Color3.fromRGB(70, 66, 74);
	const dummy = Players.CreateHumanoidModelFromDescription(look, Enum.HumanoidRigType.R15);
	dummy.Name = `Training Dummy ${index + 1}`;
	const humanoid = dummy.FindFirstChildOfClass("Humanoid");
	if (humanoid !== undefined) {
		humanoid.DisplayName = "Training Dummy";
		humanoid.MaxHealth = TRAINING.dummyHealth;
		humanoid.Health = TRAINING.dummyHealth;
		humanoid.WalkSpeed = 0;
		humanoid.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOn;
	}
	return dummy;
}

function place(index: number, home: CFrame): void {
	const dummy = build(index);
	dummy.PivotTo(home);
	dummy.Parent = Workspace;
	const root = dummy.FindFirstChild("HumanoidRootPart");
	// The server keeps their physics, so pushes from hits apply at once and look the same to everyone.
	if (root !== undefined && root.IsA("BasePart")) {
		root.SetNetworkOwner(undefined);
	}
	const humanoid = dummy.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined) {
		return;
	}
	if (index >= TRAINING.dummies - TRAINING.guardingDummies) {
		// Raise the guard again once a break wears off.
		task.spawn(() => {
			while (dummy.Parent !== undefined && humanoid.Health > 0) {
				setGuard(dummy, true);
				task.wait(0.5);
			}
		});
	}
	humanoid.Died.Connect(() => {
		task.delay(TRAINING.respawnSeconds, () => {
			dummy.Destroy();
			place(index, home);
		});
	});
	// Walk home (teleport) once a push is over, and heal up.
	let homeThread: thread | undefined;
	humanoid.HealthChanged.Connect(() => {
		if (homeThread !== undefined) {
			task.cancel(homeThread);
		}
		homeThread = task.delay(TRAINING.homeSeconds, () => {
			homeThread = undefined;
			if (humanoid.Health > 0 && dummy.Parent !== undefined) {
				if (dummy.GetPivot().Position.sub(home.Position).Magnitude > 2) {
					dummy.PivotTo(home);
				}
				humanoid.Health = humanoid.MaxHealth;
			}
		});
	});
}

export function start(): void {
	const base = spawnFrame();
	const ahead = new Vector3(base.LookVector.X, 0, base.LookVector.Z);
	const forward = ahead.Magnitude > 0.1 ? ahead.Unit : new Vector3(0, 0, -1);
	const right = forward.Cross(new Vector3(0, 1, 0));
	for (let i = 0; i < TRAINING.dummies; i += 1) {
		const offset = (i - (TRAINING.dummies - 1) / 2) * SPACING;
		const at = base.Position.add(forward.mul(DISTANCE)).add(right.mul(offset)).add(new Vector3(0, 3, 0));
		place(i, CFrame.lookAt(at, new Vector3(base.Position.X, at.Y, base.Position.Z)));
	}
}
