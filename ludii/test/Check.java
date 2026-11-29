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
 * Set ROLLS=file.jsonl to log every Humanity and control roll for test/odds.mjs.
 */
public class Check
{
	static Context c; static ContainerState cs; static int N;
	static Map<String, JSONObject> part = new HashMap<>(), sci = new HashMap<>();

	static int cnt(int s) { return cs.count(s, SiteType.Cell); }
	static String what(int s) { final int w = cs.what(s, SiteType.Cell); return w == 0 ? "" : c.components()[w].name(); }
	static int who(int s) { return cs.who(s, SiteType.Cell); }
	static int var(String v) { try { return c.state().getValue(v); } catch (Exception e) { return -1; } }
	static int block(int p) { return 600 + 60 * (p - 1); }
	static int susp() { return cnt(192); }

	static String sciJson(int p)
	{
		final Map<String, Integer> n = new TreeMap<>();
		for (int k = 0; k < 12; k++)
			for (final int s : new int[] { block(p) + 30 + k, 210 + k })
				if (sci.containsKey(what(s))) n.merge(sci.get(what(s)).getString("id"), cnt(s), Integer::sum);
		return new JSONObject(n).toString();
	}

	public static void main(final String[] a) throws Exception
	{
		final String lud = a[0]; final int games = Integer.parseInt(a[1]);
		final JSONObject L = new JSONObject(new String(Files.readAllBytes(Paths.get(lud.replace(".lud", ".layout.json")))));
		int partTotal = 0, sciTotal = 0;
		for (final Object o : L.getJSONArray("parts")) { final JSONObject j = (JSONObject) o; part.put(j.getString("piece"), j); partTotal += j.getInt("copies"); }
		for (final Object o : L.getJSONArray("science")) { final JSONObject j = (JSONObject) o; sci.put(j.getString("piece"), j); sciTotal += j.getInt("copies"); }
		final List<String> actions = new ArrayList<>(); for (final Object o : L.getJSONArray("actions")) actions.add((String) o);
		final int VTH = L.getInt("vthreshold"), SMAX = L.getInt("suspicionMax");
		final Game g = GameLoader.loadGameFromFile(new File(lud), a.length > 2 ? Arrays.asList(a[2]) : new ArrayList<>());
		N = g.players().count();
		final int tier = N >= 5 ? 3 : 2;
		final int[] caps = new int[actions.size()];
		for (int i = 0; i < caps.length; i++)
			switch (actions.get(i)) {
				case "medicine": caps[i] = 4 * N; break;
				case "prepare": caps[i] = N; break;
				case "garrison": caps[i] = 3; break;
				case "rest": caps[i] = 1; break;
				default: caps[i] = tier;
			}
		final String[] slotType = { "arm", "arm", "leg", "leg", "chest", "head" };

		final List<String> rolls = new ArrayList<>();
		final Map<String, Integer> reasons = new TreeMap<>(), winners = new TreeMap<>();
		int errors = 0; long moves = 0, attempts = 0;
		final long t0 = System.currentTimeMillis();
		for (int gi = 0; gi < games; gi++)
		{
			final Trial t = new Trial(g); c = new Context(g, t); g.start(c);
			final Random r = new Random(1000 + gi);
			int steps = 0, prevPhase = -1, prevFirst = -1, rester = 0;
			final boolean[] wasPrepared = new boolean[N + 1];
			Map<Integer, String> daySpaces = null;
			while (!t.over() && steps < 60000)
			{
				final FastArrayList<Move> ms = g.moves(c).moves();
				cs = c.containerState(0);
				if (ms.size() == 1 && ms.get(0).toTrialFormat(c).contains("forced=true"))
				{ System.out.println("g" + gi + " stuck at step " + steps + " step=" + var("step") + " phase=" + var("phase")); errors++; break; }
				final Move m = ms.get(r.nextInt(ms.size()));
				final int mover = c.state().mover();
				String rec = null;
				if (var("phase") == 2 && cs.what(194, SiteType.Cell) == 0 && cnt(block(mover) + 54) > 0)
				{
					final JSONArray body = new JSONArray();
					for (int k = 54; k < 60; k++) body.put(part.get(what(block(mover) + k)).getString("id"));
					rec = "{\"kind\":\"humanity\",\"body\":" + body + ",\"sci\":" + sciJson(mover);
				}
				else if (var("phase") == 2 && cs.what(194, SiteType.Cell) != 0 && !m.isPass())
					rec = "{\"kind\":\"control\",\"sci\":" + sciJson(mover);
				final int creaturesBefore = cnt(block(mover) + 52);

				g.apply(c, m); steps++; cs = c.containerState(0);
				if (rec != null)
				{
					final boolean ok = rec.contains("humanity") ? cnt(block(mover) + 52) > creaturesBefore : cs.what(194, SiteType.Cell) == 0;
					rolls.add(rec + ",\"success\":" + ok + "}");
				}
				if (var("phase") < 0) continue;

				final List<String> bad = new ArrayList<>();
				int parts = 0, science = 0, pool = 0;
				for (int s = 0; s < 960; s++)
				{
					if (part.containsKey(what(s))) parts += cnt(s);
					if (sci.containsKey(what(s))) science += cnt(s);
				}
				if (parts != partTotal) bad.add("parts=" + parts);
				if (science != sciTotal) bad.add("science=" + science);
				int market = 0, deck = 0;
				for (int s = 180; s < 184; s++) market += cnt(s);
				for (int s = 120; s < 180; s++) deck += cnt(s);
				if (var("step") == 0 && deck > 0 && market != L.getInt("marketSize")) bad.add("market=" + market);
				if (susp() > SMAX) bad.add("suspicion=" + susp());
				for (int s = 196; s < 203; s++) pool += cnt(s);
				if (pool != 1) bad.add("objectives left=" + pool);
				final int phase = var("phase");
				for (int p = 1; p <= N; p++)
				{
					final int b = block(p);
					if (what(b + 48).isEmpty()) bad.add("no objective p" + p);
					int igors = 0;
					for (int s = 0; s < 960; s++) if (what(s).equals("Igor" + p)) igors += cnt(s);
					if (igors < 1 || igors > L.getInt("maxIgors")) bad.add("igors p" + p + "=" + igors);
					for (final int s : new int[] { b + 45, b + 46 })
						if (!what(s).isEmpty() && (who(s) != p || !what(s).matches("(Scientist|Igor)" + p))) bad.add("home p" + p + " holds " + what(s));
					final boolean prepared = cnt(b + 59) > 0;
					if (prepared && !wasPrepared[p])
					{
						attempts++;
						int vit = 0;
						for (int k = 0; k < 6; k++)
						{
							final JSONObject j = part.get(what(b + 54 + k));
							if (j == null || !j.getString("type").equals(slotType[k])) bad.add("slot " + k + " p" + p + " holds " + what(b + 54 + k));
							else vit += j.getInt("vit");
						}
						for (int k = 0; k < 12; k++)
							for (final int s : new int[] { b + 30 + k, 210 + k })
								if (sci.containsKey(what(s))) vit += cnt(s) * sci.get(what(s)).getInt("vit");
						if (vit < VTH) bad.add("prepared p" + p + " with Vitality " + vit);
					}
					wasPrepared[p] = prepared;
				}
				for (int i = 0; i < caps.length; i++)
				{
					int occ = 0;
					for (int k = 0; k < 30; k++) if (cnt(240 + 30 * i + k) > 0) occ++;
					if (occ > caps[i]) bad.add(actions.get(i) + " holds " + occ);
				}
				// Day spaces never change at night.
				if (phase == 1)
				{
					final Map<Integer, String> now = new HashMap<>();
					for (int s = 240; s < 420; s++) if (cnt(s) > 0) now.put(s, what(s));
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
			final Set<Integer> W = new TreeSet<>();
			for (int p = 1; p <= N; p++)
			{
				final String role = what(block(p) + 48);
				final boolean w = reason.equals("unleashed") ? role.equals("Unleasher") : reason.equals("mob") ? role.equals("Inquisitor")
					: reason.equals("stable1") ? role.equals("Prometheus") && cnt(block(p) + 52) > 0 : role.equals("Visionary");
				if (w) W.add(p);
				if (w) winners.merge(reason + ":" + role, 1, Integer::sum);
			}
			if (W.isEmpty()) winners.merge(reason + ":nobody", 1, Integer::sum);
			final double[] rk = t.ranking(); boolean ok = true;
			for (int p = 1; p <= N; p++) for (int q = 1; q <= N; q++)
				if (W.isEmpty() ? rk[p] != rk[q] : (W.contains(p) && !W.contains(q) && rk[p] >= rk[q])) ok = false;
			if (!ok) { errors++; System.out.println("g" + gi + " ranking " + Arrays.toString(rk) + " but winners " + W + " (" + reason + ")"); }
		}
		System.out.printf("%d games, %d players: errors=%d avgMoves=%.0f attempts=%d time=%ds%n",
			games, N, errors, moves / (double) games, attempts, (System.currentTimeMillis() - t0) / 1000);
		System.out.println("end reasons: " + reasons);
		System.out.println("winners: " + winners);
		if (System.getenv("ROLLS") != null) Files.write(Paths.get(System.getenv("ROLLS")), rolls);
	}

}
