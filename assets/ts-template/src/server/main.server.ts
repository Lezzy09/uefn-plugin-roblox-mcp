import { serverNet } from "shared/net";
import * as abilities from "./abilities";
import * as dummies from "./dummies";
import * as character from "./character";
import * as coins from "./coins";
import * as data from "./data";
import * as economy from "./economy";
import * as leaderstats from "./leaderstats";
import * as limits from "./limits";

// Create remotes before any service binds handlers or sends events.
serverNet.start();

limits.start();
leaderstats.start();
character.start();
economy.start();
data.start();
coins.start();
abilities.start();
dummies.start();
