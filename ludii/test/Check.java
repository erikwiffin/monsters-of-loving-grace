import java.io.File; import java.nio.file.*; import java.util.*;
import game.Game; import other.GameLoader; import other.context.Context; import other.trial.Trial; import other.move.Move;
import main.collections.FastArrayList; import org.json.*; import game.types.board.SiteType; import other.state.container.ContainerState;

public class Check {
  static JSONObject L; static Context c; static ContainerState cs;
  static int cnt(int s){ return cs.count(s, SiteType.Cell); }
  static int ps(int p, int site){ return site + 90*(p-1); }
  static int var(String v){ try { return c.state().getValue(v);} catch(Exception e){ return -1; } }
  static String what(int s){ int w=cs.what(s, SiteType.Cell); return w==0? "-" : c.components()[w].name(); }
  static List<String> rolls=new ArrayList<>(); static JSONArray SC;
  static String sciJson(int p){ StringBuilder b=new StringBuilder("{"); for(int k=0;k<SC.length();k++){ int n=cnt(ps(p,L.getInt("SHEET")+k))+cnt(L.getInt("PUB")+k); if(n>0) b.append(b.length()>1?",":"").append("\""+SC.getJSONObject(k).getString("id")+"\":"+n);} return b.append("}").toString(); }
  public static void main(String[] a) throws Exception {
    String lud=a[0]; int games=Integer.parseInt(a[1]); String opt = a.length>2 ? a[2] : null;
    L=new JSONObject(new String(Files.readAllBytes(Paths.get(lud.replace(".lud",".layout.json")))));
    List<String> opts=new ArrayList<>(); if(opt!=null) opts.add(opt);
    Game g=GameLoader.loadGameFromFile(new File(lud), opts);
    int N=g.players().count(); JSONArray parts=L.getJSONArray("parts"), sci=L.getJSONArray("science"); SC=sci;
    int partTotal=0; for(int i=0;i<parts.length();i++) partTotal+=parts.getJSONObject(i).getInt("copies");
    int sciTotal=0; for(int i=0;i<sci.length();i++) sciTotal+=sci.getJSONObject(i).getInt("copies");
    Map<String,Integer> reasons=new TreeMap<>(), winRoles=new TreeMap<>(); int errors=0; long moves=0, rounds=0, attempts=0, monsters=0, subdues=0, declines=0, truncated=0;
    long t0=System.currentTimeMillis();
    for(int gi=0; gi<games; gi++){
      Trial t=new Trial(g); c=new Context(g,t); g.start(c); Random r=new Random(1000+gi); int steps=0;
      int[] prevPrep=new int[N+1]; int prevMon=0; int prevPh=-1, prevFirst=-1, lastRester=0; int[] dayOcc=new int[6];
      while(!t.over() && steps<60000){
        FastArrayList<Move> ms=g.moves(c).moves();
        if(ms.size()==1 && ms.get(0).toTrialFormat(c).contains("forced=true")){ System.out.println("g"+gi+" STUCK at step "+steps+" Step="+var("Step")+" Ph="+var("Ph")+" Mon="+var("Mon")+" mover="+c.state().mover()); errors++; break; }
        Move m=ms.get(r.nextInt(ms.size()));
        cs=c.containerState(0); int mv=c.state().mover(); String rec=null;
        if(var("Ph")==2 && var("Mon")==0 && cnt(ps(mv,L.getInt("SHEET")+L.getInt("S_PREP")))==1){
          StringBuilder b=new StringBuilder("{\"kind\":\"humanity\",\"body\":["); boolean first=true;
          for(int v=0;v<parts.length();v++) for(int n=0;n<cnt(ps(mv,L.getInt("BODY")+v));n++){ b.append(first?"":",").append("\""+parts.getJSONObject(v).getString("id")+"\""); first=false; }
          rec=b.append("],\"sci\":").append(sciJson(mv)).toString(); }
        if(var("Ph")==2 && var("Mon")==1 && !m.isPass()) rec="{\"kind\":\"control\",\"sci\":"+sciJson(mv);
        if(var("Mon")==1 && var("Ph")==2){ boolean sel=false; for(Move x:ms) if(!x.isPass()) sel=true; if(sel){ if(m.isPass()) declines++; else subdues++; } }
        g.apply(c,m); steps++; cs=c.containerState(0);
        if(rec!=null) rolls.add(rec+",\"success\":"+(var("Mon")==0)+"}");
        if(var("Ph")<0) continue;
        // invariants
        List<String> bad=new ArrayList<>();
        int pt=0; for(int v=0;v<parts.length();v++){ pt+=cnt(L.getInt("DECK")+v)+cnt(L.getInt("DISC")+v)+cnt(L.getInt("TRAY")+v); for(int p=1;p<=N;p++) pt+=cnt(ps(p,L.getInt("HAND")+v))+cnt(ps(p,L.getInt("BODY")+v)); }
        if(pt!=partTotal) bad.add("parts="+pt);
        int st=0, mk=0, dk=0; for(int k=0;k<sci.length();k++){ dk+=cnt(L.getInt("SCIDECK")+k); mk+=cnt(L.getInt("MARKET")+k); st+=cnt(L.getInt("SCIDECK")+k)+cnt(L.getInt("MARKET")+k)+cnt(L.getInt("PUB")+k)+cnt(L.getInt("FRESH")+k); for(int p=1;p<=N;p++) st+=cnt(ps(p,L.getInt("SHEET")+k)); }
        if(st!=sciTotal) bad.add("science="+st);
        if(var("Step")==0 && dk>0 && mk!=L.getInt("marketSize")) bad.add("market="+mk+" deck="+dk);
        int susp=var("Susp"); if(susp<0||susp>L.getInt("suspicionMax")||cnt(L.getInt("SUSP"))!=susp) bad.add("susp="+susp+"/"+cnt(L.getInt("SUSP")));
        int pool=0; for(int k=0;k<4;k++) pool+=cnt(L.getInt("POOL")+k); if(pool!=1) bad.add("pool="+pool);
        for(int p=1;p<=N;p++){
          if(what(ps(p,L.getInt("SHEET")+L.getInt("S_OBJ"))).equals("-")) bad.add("noRole"+p);
          int owned=cnt(ps(p,L.getInt("SHEET")+L.getInt("S_OWNED"))); if(owned<1||owned>3) bad.add("owned"+p+"="+owned);
          int prep=cnt(ps(p,L.getInt("SHEET")+L.getInt("S_PREP")));
          if(prep==1 && prevPrep[p]==0){ attempts++;
            int vit=0; int[] tc=new int[4]; String[] ty={"arm","leg","chest","head"};
            for(int v=0;v<parts.length();v++){ int n=cnt(ps(p,L.getInt("BODY")+v)); vit+=n*parts.getJSONObject(v).getInt("vit"); tc[Arrays.asList(ty).indexOf(parts.getJSONObject(v).getString("type"))]+=n; }
            for(int k=0;k<sci.length();k++) vit+=(cnt(ps(p,L.getInt("SHEET")+k))+cnt(L.getInt("PUB")+k))*sci.getJSONObject(k).getInt("vit");
            if(vit<L.getInt("vthreshold")||tc[0]!=2||tc[1]!=2||tc[2]!=1||tc[3]!=1) bad.add("body p"+p+" vit="+vit+" "+Arrays.toString(tc));
          }
          prevPrep[p]=prep;
        }
        if(var("Mon")==1 && prevMon==0) monsters++; prevMon=var("Mon");
        int ph=var("Ph");
        if(ph==1) lastRester=var("Rester");
        if(ph==0 && prevPh==2){ int exp = lastRester>0 ? lastRester : (prevFirst % N)+1; if(var("First")!=exp) bad.add("first="+var("First")+" expected "+exp); }
        if(ph==0 && prevPh!=0 && c.state().next()!=var("First") && c.state().mover()!=var("First")) {}
        if((ph==0||ph==1) && prevPh!=ph && prevPh>=0 && c.state().mover()!=var("First")) bad.add("phase start mover="+c.state().mover()+" first="+var("First"));
        if(ph==1 && prevPh==0) for(int k=0;k<6;k++) dayOcc[k]=var("Occ"+k);
        if(ph==1) for(int k=0;k<6;k++) if(var("Occ"+k)!=dayOcc[k]) bad.add("day space "+k+" used at night");
        int[] caps={4*N, N<5?2:3, N<5?2:3, N<5?2:3, N<5?2:3, 3, N, N<5?2:3, N<5?2:3, N<5?2:3, N<5?2:3, 1};
        for(int k=0;k<12;k++){ int occ=var("Occ"+k), pcs=0; for(int sl=0;sl<30;sl++) if(cs.what(L.getJSONArray("ACT").getInt(k)+sl, SiteType.Cell)!=0) pcs++; if(occ>caps[k]||(ph<2&&occ!=pcs)) bad.add("occ"+k+"="+occ+" pieces="+pcs); }
        for(int p=1;p<=N;p++){ int ig=cnt(ps(p,L.getInt("SHEET")+L.getInt("S_IGORHOME"))); for(int k=0;k<12;k++) for(int sl=0;sl<30;sl++){ int site=L.getJSONArray("ACT").getInt(k)+sl; if(cs.who(site,SiteType.Cell)==p && c.components()[cs.what(site,SiteType.Cell)].name().startsWith("Igor")) ig++; }
          for(int col: new int[]{L.getInt("S_SCIHOME"), L.getInt("S_IGORHOME")}){ int site=ps(p,L.getInt("SHEET")+col); int w=cs.what(site,SiteType.Cell); if(w!=0 && (cs.who(site,SiteType.Cell)!=p || !c.components()[w].name().matches("(Scientist|Igor)"+p))) bad.add("home p"+p+" holds "+c.components()[w].name()); }
          if(ph<2 && ig!=cnt(ps(p,L.getInt("SHEET")+L.getInt("S_OWNED")))) bad.add("igors p"+p+"="+ig); }
        prevPh=ph; prevFirst=var("First");
        if(!bad.isEmpty()){ errors++; if(errors<20) System.out.println("g"+gi+" step "+steps+" "+bad+" last="+m.toTrialFormat(c)); }
      }
      moves+=steps; rounds+=Math.max(0,var("Round"));
      if(!t.over()){ truncated++; reasons.merge("TRUNCATED",1,Integer::sum); continue; }
      int over=var("Over"), susp=var("Susp"), stableN=var("StableN");
      String reason = over==2 ? "unleashed" : over==3 ? (stableN==1?"stable1":"stable2+") : susp>=L.getInt("suspicionMax") ? "mob" : "??"+over;
      reasons.merge(reason,1,Integer::sum);
      // expected winners
      Set<Integer> W=new TreeSet<>(); String[] role=new String[N+1];
      for(int p=1;p<=N;p++){ role[p]=what(ps(p,L.getInt("SHEET")+L.getInt("S_OBJ")));
        boolean w = reason.equals("unleashed") ? role[p].equals("Unleasher") : reason.equals("mob") ? role[p].equals("Inquisitor")
          : reason.equals("stable1") ? (role[p].equals("Prometheus") && cnt(ps(p,L.getInt("SHEET")+L.getInt("S_STABLE")))>0) : role[p].equals("Visionary");
        if(w) W.add(p); }
      double[] rk=t.ranking(); boolean ok=true;
      if(W.isEmpty()){ for(int p=2;p<=N;p++) if(rk[p]!=rk[1]) ok=false; winRoles.merge(reason+":nobody",1,Integer::sum); }
      else { for(int p=1;p<=N;p++) for(int q=1;q<=N;q++) if(W.contains(p)&&!W.contains(q)&&rk[p]>=rk[q]) ok=false; for(int p:W) winRoles.merge(reason+":"+role[p],1,Integer::sum); }
      if(!ok){ errors++; System.out.println("g"+gi+" ranking mismatch "+reason+" W="+W+" ranks="+Arrays.toString(rk)); }
    }
    System.out.printf("%d games, %d players: errors=%d truncated=%d avgMoves=%.0f avgRounds=%.1f attempts=%d monsters=%d subdueTries=%d declines=%d time=%ds%n",
      games, N, errors, truncated, moves/(double)games, rounds/(double)games, attempts, monsters, subdues, declines, (System.currentTimeMillis()-t0)/1000);
    if(System.getenv("ROLLS")!=null) Files.write(Paths.get(System.getenv("ROLLS")), rolls);
    System.out.println("end reasons: "+reasons); System.out.println("winners: "+winRoles);
  }
}
