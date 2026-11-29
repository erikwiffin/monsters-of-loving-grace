import java.io.File; import java.util.*; import game.Game; import other.GameLoader; import other.context.Context; import other.trial.Trial; import other.move.Move; import main.collections.FastArrayList; import game.types.board.SiteType;
public class Hid { public static void main(String[] a){ Game g=GameLoader.loadGameFromFile(new File(a[0]), Arrays.asList("Players/4")); int N=4; int bad=0;
 for(int gi=0;gi<50;gi++){ Trial t=new Trial(g); Context c=new Context(g,t); g.start(c); Random r=new Random(gi); int step=0;
  while(!t.over()){ FastArrayList<Move> ms=g.moves(c).moves(); g.apply(c, ms.get(r.nextInt(ms.size()))); step++; var cs=c.containerState(0);
   if(step==1||(!t.over()&&step%97==0)) for(int p=1;p<=N;p++) for(int q=1;q<=N;q++){ int site=588+90*(p-1); boolean h=cs.isHiddenWhat(q, site, 0, SiteType.Cell); if(h!=(p!=q)){bad++; System.out.println("g"+gi+" step"+step+" obj"+p+" hidden to "+q+"="+h);} 
     for(int k=150;k<154;k++) if(!cs.isHiddenCount(q,k,0,SiteType.Cell)){bad++; System.out.println("pool visible");} } }
  var cs=c.containerState(0); for(int p=1;p<=N;p++) for(int q=1;q<=N;q++) if(cs.isHiddenWhat(q,588+90*(p-1),0,SiteType.Cell)){bad++; System.out.println("g"+gi+" end: obj"+p+" still hidden to "+q+" status "+t.status());} for(int k=150;k<154;k++) if(cs.isHiddenCount(1,k,0,SiteType.Cell)) {bad++; System.out.println("g"+gi+" end: pool hidden");} }
 System.out.println("hidden-info problems: "+bad); }}
