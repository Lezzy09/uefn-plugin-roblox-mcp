/**
 * Knocks a character down for `seconds`, then stands it back up. Call it where the character's physics
 * lives: on the player's own client for a player, on the server for a dummy or NPC.
 */
export function knockDown(character: Model, seconds: number): void {
	const humanoid = character.FindFirstChildOfClass("Humanoid");
	if (humanoid === undefined || humanoid.Health <= 0) {
		return;
	}
	humanoid.ChangeState(Enum.HumanoidStateType.FallingDown);
	task.delay(seconds, () => {
		if (humanoid.Parent !== undefined && humanoid.Health > 0) {
			humanoid.ChangeState(Enum.HumanoidStateType.GettingUp);
		}
	});
}
