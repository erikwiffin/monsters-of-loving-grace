import java.io.File;
import java.nio.file.*;
import java.util.*;

import game.Game;
import game.types.board.SiteType;
import main.collections.FastArrayList;
import org.json.*;
import other.GameLoader;
import other.context.Context;
import other.move.Move;
import other.state.container.ContainerState;
import other.trial.Trial;

/**
 * Plays random games of monsters-of-loving-grace.lud and checks rule invariants
 * after every move. Usage: java Check game.lud games [Players/N]
 * Set ROLLS=file.jsonl to log Humanity and control rolls for test/odds.mjs.
 * The board layout is read from the .layout.json the generator writes.
 */
public class Check
{
	static Context c; static ContainerState cs; static int N, W, SITES, PLAYERS;
	static JSONObject L, COL;
	static Map<String, JSONObject> part = new HashMap<>(), sci = new HashMap<>();

	static int cnt(final int s) { return cs.count(s, SiteType.Cell); }
	static String what(final int s) { final int w = cs.what(s, SiteType.Cell); return w == 0 ? "" : c.components()[w].name(); }
	static int who(final int s) { return cs.who(s, SiteType.Cell); }
	static int var(final String v) { try { return c.state().getValue(v); } catch (final Exception e) { return -1; } }
	static int sheet(final int p, final String col) { return PLAYERS + 2 * W * (p - 1) + W + COL.getInt(col); }
	static int hand(final int p) { return PLAYERS + 2 * W * (p - 1); }
	static int body(final int p, final int k) { return sheet(p, "body") + k; }
	static int susp() { return cnt(L.getInt("suspicion")); }
	static int holds(final int p, final String piece)
	{
		int n = 0;
		for (int k = 0; k < sci.size(); k++)
			for (final int s : new int[] { PLAYERS + 2 * W * (p - 1) + W + k, L.getInt("published") + k })
				if (what(s).equals(piece)) n += cnt(s);
		return n;
	}
	static String sciJson(final int p)
	{
		final Map<String, Integer> n = new TreeMap<>();
		for (final JSONObject s : sci.values()) { final int h = holds(p, s.getString("piece")); if (h > 0) n.put(s.getString("id"), h); }
		return new JSONObject(n).toString();
	}
	static String cardWith(final String key)
	{
		for (final JSONObject s : sci.values()) if (s.optInt(key) > 0) return s.getString("piece");
		return null;
	}

	public static void main(final String[] a) throws Exception
	{
		final String lud = a[0]; final int games = Integer.parseInt(a[1]);
		final JSONObject J = new JSONObject(new String(Files.readAllBytes(Paths.get(lud.replace(".lud", ".layout.json")))));
		L = J.getJSONObject("L"); COL = J.getJSONObject("COL"); W = J.getInt("W"); PLAYERS = L.getInt("players"); SITES = J.getInt("rows") * W;
		int partTotal = 0, sciTotal = 0;
		for (final Object o : J.getJSONArray("parts")) { final JSONObject j = (JSONObject) o; part.put(j.getString("piece"), j); partTotal += j.getInt("copies"); }
		for (final Object o : J.getJSONArray("science")) { final JSONObject j = (JSONObject) o; sci.put(j.getString("piece"), j); sciTotal += j.getInt("copies"); }
		final List<String> actions = new ArrayList<>(); for (final Object o : J.getJSONArray("actions")) actions.add((String) o);
		final int VTH = J.getInt("vthreshold"), HTH = J.getInt("hthreshold"), CTH = J.getInt("cthreshold"), SMAX = J.getInt("suspicionMax");
		final String spark = cardWith("rerollHumanity"), nerve = cardWith("rerollControl"), retainers = cardWith("igors");
		final Game g = GameLoader.loadGameFromFile(new File(lud), a.length > 2 ? Arrays.asList(a[2]) : new ArrayList<>());
		N = g.players().count();
		final int[] caps = new int[actions.size()];
		for (int i = 0; i < caps.length; i++)
		{
			final Object cap = J.getJSONObject("capacities").get(actions.get(i));
			if (cap == JSONObject.NULL) caps[i] = J.getJSONObject("phases").getString(actions.get(i)).equals("day") ? (1 + J.getInt("maxIgors")) * N : N;
			else if (cap instanceof Integer) caps[i] = (Integer) cap;
			else { final JSONObject t = (JSONObject) cap; int best = -1, v = 0; for (final String k : t.keySet()) if (Integer.parseInt(k) <= N && Integer.parseInt(k) > best) { best = Integer.parseInt(k); v = t.getInt(k); } caps[i] = v; }
		}
		final String[] slotType = { "arm", "arm", "leg", "leg", "chest", "head" };

		final List<String> rolls = new ArrayList<>();
		final Map<String, Integer> reasons = new TreeMap<>(), winners = new TreeMap<>();
		int errors = 0, sacrifices = 0, letters = 0, rerolls = 0; long moves = 0, attempts = 0;
		final long t0 = System.currentTimeMillis();
		for (int gi = 0; gi < games; gi++)
		{
			final Trial t = new Trial(g); c = new Context(g, t); g.start(c);
			final Random r = new Random(1000 + gi);
			int steps = 0, prevPhase = -1, prevFirst = -1, rester = 0, prevRemains = 0;
			final boolean[] wasPrepared = new boolean[N + 1];
			Map<Integer, String> daySpaces = null;
			while (!t.over() && steps < 60000)
			{
				final FastArrayList<Move> ms = g.moves(c).moves();
				cs = c.containerState(0);
				final Move m = ms.get(r.nextInt(ms.size()));
				final int mover = c.state().mover();
				final boolean forced = ms.size() == 1 && m.toTrialFormat(c).contains("forced=true");
				if (forced && (var("phase") != 0 && var("phase") != 1 || cs.what(sheet(mover, "passed"), SiteType.Cell) == 0))
				{ errors++; System.out.println("g" + gi + " stuck at step " + steps + " step=" + var("step") + " phase=" + var("phase")); break; }

				// Rolls whose outcome is settled in this move: no reroll card applies.
				String rec = null; int expectedDice = 0;
				final boolean monster = cs.what(L.getInt("monster"), SiteType.Cell) != 0;
				if (var("phase") == 2 && var("step") == 0 && !monster && cnt(body(mover, 5)) > 0 && (spark == null || holds(mover, spark) == 0))
				{
					final JSONArray b = new JSONArray(); expectedDice = 1;
					for (int k = 0; k < 6; k++) { final JSONObject pj = part.get(what(body(mover, k))); b.put(pj.getString("id")); if (pj.getInt("hum") != 0) expectedDice++; }
					for (final JSONObject s : sci.values()) if (s.getInt("hum") > 0) expectedDice += holds(mover, s.getString("piece"));
					rec = "{\"kind\":\"humanity\",\"body\":" + b + ",\"sci\":" + sciJson(mover);
				}
				else if (var("phase") == 2 && var("step") == 0 && monster && !m.isPass() && (nerve == null || holds(mover, nerve) == 0))
				{
					expectedDice = 1;
					for (final JSONObject s : sci.values()) if (s.getInt("ctlDie") > 0) expectedDice += holds(mover, s.getString("piece"));
					rec = "{\"kind\":\"control\",\"sci\":" + sciJson(mover);
				}
				final int creaturesBefore = cnt(sheet(mover, "creature"));
				final int stepBefore = var("step");

				g.apply(c, m); steps++; cs = c.containerState(0);
				if (stepBefore == 0 && var("step") >= 9) rerolls++;
				if (stepBefore == 8 && var("step") == 0) letters++;
				final List<String> bad = new ArrayList<>();
				if (rec != null)
				{
					final boolean ok = rec.contains("humanity") ? cnt(sheet(mover, "creature")) > creaturesBefore : cs.what(L.getInt("monster"), SiteType.Cell) == 0;
					rolls.add(rec + ",\"success\":" + ok + "}");
					int total = 0, dice = 0;
					for (int s = L.getInt("dice"); s < L.getInt("dice") + W; s++)
						if (cnt(s) > 0) { final boolean less = what(s).startsWith("Less"); total += less ? -cnt(s) : cnt(s); if (!what(s).equals("Bonus")) dice++; }
					if (dice != expectedDice) bad.add(rec.substring(9, 17) + " rolled " + dice + " dice, expected " + expectedDice);
					if ((total >= (rec.contains("humanity") ? HTH : CTH)) != ok) bad.add("dice total " + total + " disagrees with the outcome");
				}
				if (var("phase") < 0) continue;

				int parts = 0, science = 0, pool = 0, remains = 0;
				for (int s = 0; s < SITES; s++)
				{
					if (part.containsKey(what(s))) parts += cnt(s);
					if (sci.containsKey(what(s))) science += cnt(s);
					if (what(s).equals("Remains")) remains++;
				}
				if (parts != partTotal) bad.add("parts=" + parts);
				if (science != sciTotal) bad.add("science=" + science);
				int market = 0, deck = 0;
				for (int s = L.getInt("market"); s < L.getInt("market") + J.getInt("marketSize"); s++) market += cnt(s);
				for (int s = L.getInt("scienceDeck"); s < L.getInt("scienceDeck") + 60; s++) deck += cnt(s);
				if (var("step") == 0 && deck > 0 && market != J.getInt("marketSize")) bad.add("market=" + market);
				if (susp() > SMAX) bad.add("suspicion=" + susp());
				for (int s = L.getInt("pool"); s < L.getInt("pool") + 7; s++) pool += cnt(s);
				if (pool != 1) bad.add("objectives left=" + pool);
				final int phase = var("phase");
				for (int p = 1; p <= N; p++)
				{
					if (what(sheet(p, "objective")).isEmpty()) bad.add("no objective p" + p);
					int igors = 0;
					for (int s = 0; s < SITES; s++) if (what(s).equals("Igor" + p)) igors += cnt(s);
					final int limit = J.getInt("maxIgors") + (retainers == null ? 0 : holds(p, retainers));
					if (igors > limit) bad.add("igors p" + p + "=" + igors + " > " + limit);
					for (final String col : new String[] { "scientist", "igors" })
					{
						final int s = sheet(p, col);
						if (!what(s).isEmpty() && (who(s) != p || !what(s).matches("(Scientist|Igor)" + p))) bad.add("home p" + p + " holds " + what(s));
					}
					final boolean prepared = cnt(body(p, 5)) > 0;
					if (prepared && !wasPrepared[p])
					{
						attempts++;
						int vit = 0;
						for (int k = 0; k < 6; k++)
						{
							final JSONObject j = part.get(what(body(p, k)));
							if (j == null || !j.getString("type").equals(slotType[k])) bad.add("slot " + k + " p" + p + " holds " + what(body(p, k)));
							else vit += j.getInt("vit");
						}
						for (final JSONObject s : sci.values()) vit += holds(p, s.getString("piece")) * s.getInt("vit");
						if (vit < VTH) bad.add("prepared p" + p + " with Vitality " + vit);
					}
					wasPrepared[p] = prepared;
				}
				if (remains > prevRemains) sacrifices++;
				prevRemains = remains;
				for (int i = 0; i < caps.length; i++)
				{
					int occ = 0;
					for (int k = 0; k < W; k++) if (cnt(L.getInt("actions") + W * i + k) > 0) occ++;
					if (occ > caps[i]) bad.add(actions.get(i) + " holds " + occ);
				}
				// Day spaces never change at night.
				if (phase == 1)
				{
					final Map<Integer, String> now = new HashMap<>();
					for (int i = 0; i < actions.size(); i++)
						if (J.getJSONObject("phases").getString(actions.get(i)).equals("day"))
							for (int k = 0; k < W; k++) { final int s = L.getInt("actions") + W * i + k; if (cnt(s) > 0) now.put(s, what(s)); }
					if (daySpaces == null) daySpaces = now; else if (!now.equals(daySpaces)) bad.add("day space used at night");
				}
				else daySpaces = null;
				if (phase == 1) rester = var("rester");
				if (phase == 0 && prevPhase == 2)
				{
					final int expected = rester > 0 ? rester : prevFirst % N + 1;
					if (var("first") != expected) bad.add("first=" + var("first") + " expected " + expected);
				}
				if ((phase == 0 || phase == 1) && prevPhase != phase && prevPhase >= 0 && c.state().mover() != var("first"))
					bad.add("phase starts with p" + c.state().mover() + ", first is p" + var("first"));
				prevPhase = phase; prevFirst = var("first");
				if (!bad.isEmpty()) { errors++; if (errors < 20) System.out.println("g" + gi + " step " + steps + " " + bad + " after " + m.toTrialFormat(c)); }
			}
			moves += steps;
			if (!t.over()) { reasons.merge("TRUNCATED", 1, Integer::sum); continue; }
			final int over = var("over"), stable = var("stable");
			final String reason = over == 2 ? "unleashed" : over == 3 ? (stable == 1 ? "stable1" : "stable2+") : susp() >= SMAX ? "mob" : "??";
			reasons.merge(reason, 1, Integer::sum);
			final Set<Integer> W2 = new TreeSet<>();
			for (int p = 1; p <= N; p++)
			{
				final String role = what(sheet(p, "objective"));
				final boolean w = reason.equals("unleashed") ? role.equals("Unleasher") : reason.equals("mob") ? role.equals("Inquisitor")
					: reason.equals("stable1") ? role.equals("Prometheus") && cnt(sheet(p, "creature")) > 0 : role.equals("Visionary");
				if (w) { W2.add(p); winners.merge(reason + ":" + role, 1, Integer::sum); }
			}
			if (W2.isEmpty()) winners.merge(reason + ":nobody", 1, Integer::sum);
			final double[] rk = t.ranking(); boolean ok = true;
			for (int p = 1; p <= N; p++) for (int q = 1; q <= N; q++)
				if (W2.isEmpty() ? rk[p] != rk[q] : (W2.contains(p) && !W2.contains(q) && rk[p] >= rk[q])) ok = false;
			if (!ok) { errors++; System.out.println("g" + gi + " ranking " + Arrays.toString(rk) + " but winners " + W2 + " (" + reason + ")"); }
		}
		System.out.printf("%d games, %d players: errors=%d avgMoves=%.0f attempts=%d sacrifices=%d letters=%d rerolls=%d time=%ds%n",
			games, N, errors, moves / (double) games, attempts, sacrifices, letters, rerolls, (System.currentTimeMillis() - t0) / 1000);
		System.out.println("end reasons: " + reasons);
		System.out.println("winners: " + winners);
		if (System.getenv("ROLLS") != null) Files.write(Paths.get(System.getenv("ROLLS")), rolls);
	}
}
