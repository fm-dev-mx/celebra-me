/** The cloth: a sheet of tulle seen against the light. */
export const CLOTH_VERTEX = `
precision highp float;
attribute vec3 p, n; attribute vec2 r, u; uniform vec2 S; uniform float C, I; varying vec3 N; varying vec2 R, U, G; varying float Z;
const float E=1.5;
void main(){
 vec3 q=p; float sw=I*(.35+.65*u.y);
 q.x+=sw*.006*sin(C*1.1+u.x*7.+u.y*3.); q.z+=sw*.02*sin(C*.9+u.x*9.+u.y*4.);
 N=n+vec3(sw*.12*cos(C*.9+u.x*9.+u.y*4.),0.,0.); R=r; U=u; Z=q.z;
 float d=E-q.z; float a=S.x/S.y;
 gl_Position=vec4(q.x*2.*E/a, q.y*2.*E, (d-.12)*1.02-.05, d);
 G=vec2(q.x*E/d/a+.5,.5-q.y*E/d);
}`;

export const CLOTH_FRAGMENT = `#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 N; varying vec2 R, U, G; varying float Z; uniform vec2 S, sol, W; uniform float A, EM, B, DE; uniform sampler2D tx;
float hex(vec2 p){vec2 s=vec2(1.,1.732);vec2 a=mod(p,s)-s*.5,b=mod(p-s*.5,s)-s*.5;vec2 g=dot(a,a)<dot(b,b)?a:b;g=abs(g);return max(dot(g,vec2(.5,.866)),g.x);}
void main(){
 vec3 n=normalize(N); float z=abs(n.z);
 vec2 cl=U*W;
 float f1=sin(cl.x*96.+2.4*sin(cl.y*7.+cl.x*5.)),f2=sin(cl.x*41.-cl.y*9.+2.*sin(cl.y*4.));
 n=normalize(n+vec3(.13*f1+.12*f2,.05*f2,0.)); z=abs(n.z);
 float d=.44+.05*f1+DE; float a=1.-exp(-d/max(z,.17));
 vec2 q=cl/.0058; float fw=max(length(dFdx(q)),length(dFdy(q)));
 float net=smoothstep(.34,.47,hex(q)); float vis=smoothstep(.60,.18,fw)*(1.-B);
 a*=mix(1.,.62+.85*net,vis);
 float ex=min(U.x,1.-U.x)*W.x,ey=(1.-U.y)*W.y,e=min(ex,ey);
 float hem=(smoothstep(.0045,.002,abs(e-.004))+.55*smoothstep(.0022,.001,abs(e-.017)))*(1.-B);
 a=clamp(a+hem*.5,0.,mix(.985,1.,B));
 vec2 g=(G-sol)*vec2(S.x/S.y,1.); float r2=dot(g,g);
 float sun=exp(-r2*7.)*.75+exp(-r2*1.5)*.45;
 vec3 nn=vec3(n.xy*n.z/sqrt(n.z*n.z+.05),z); float l=clamp(dot(nn,normalize(vec3(-g.x*1.6,.45+g.y,.75))),0.,1.);
 vec3 sh=vec3(.55,.655,.64),lt=vec3(.975,.96,.915);
 vec3 c=mix(sh,lt,smoothstep(.15,.98,l));
 c=1.-(1.-c)*(1.-vec3(1.,.80,.55)*sun*(.30+.45*(1.-z)));
 c=mix(c,vec3(.93,.95,.92),.55*smoothstep(.45,.1,z)); c+=.14*pow(l,18.);
 vec4 h=(R.x>0.&&R.x<1.&&R.y>0.&&R.y<1.)?texture2D(tx,R):vec4(0.); h*=EM;
 vec4 o=vec4(min(c,vec3(1.15))*a,a); o=vec4(h.rgb*(.80+.3*l),h.a)+o*(1.-h.a);
 gl_FragColor=o*A;
}`;

/** One triangle over the whole canvas, shared by the two flat passes. */
export const QUAD_VERTEX = `attribute vec2 a;varying vec2 g;void main(){g=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}`;

/** The living photograph: sun, camera push and ripple; it ends identical to the photograph. */
export const PHOTO_FRAGMENT = `
precision highp float;
varying vec2 g; uniform vec2 S, sol, O, K; uniform float zoom, bl, sun, fl, T, ex; uniform vec2 FX, FY; uniform vec3 P; uniform sampler2D fo, bu, ma;
void main(){
 vec2 p=(g-sol)/zoom+sol; vec2 q=p*K+O;
 float m=texture2D(ma,q).r*fl;
 vec2 d=vec2(sin(q.y*34.-T*9.+q.x*21.)*.0045,(sin(q.x*38.+T*10.)*.6+sin(q.x*17.+T*6.5+q.y*9.)*.8)*.011)*m;
 vec3 c=mix(texture2D(fo,q+d).rgb,texture2D(bu,q).rgb,bl);
 c=mix(c,P,max(clamp((q.x-FX.x)/(FX.y-FX.x),0.,1.),clamp((q.y-FY.x)/(FY.y-FY.x),0.,1.)));
 vec2 r=(g-sol)*vec2(S.x/S.y,1.); float r2=dot(r,r),an=atan(r.y,r.x);
 float ray=.5+.5*sin(an*9.+1.3)*sin(an*5.-T*.5);
 vec3 w=vec3(1.,.83,.58);
 vec3 lz=w*sun*(exp(-r2*42.)*.46+exp(-r2*3.4)*.34+ray*exp(-sqrt(r2)*3.2)*.14);
 c=c*mix(vec3(1.),vec3(.93,.87,.81),ex); c=1.-(1.-c)*(1.-min(lz,vec3(.96)));
 gl_FragColor=vec4(c,1.);
}`;

/** Cloth very close to the lens: sweep and blur. */
export const NEAR_LENS_FRAGMENT = `
precision highp float;
varying vec2 g; uniform vec2 dir, S, sol; uniform float rad, wash; uniform sampler2D tx;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
 vec2 p=vec2(g.x,1.-g.y); vec4 c=vec4(0.); float j=h(gl_FragCoord.xy)-.5;
 for(int i=0;i<11;i++){float k=(float(i)-5.+j)/5.; c+=texture2D(tx,p+dir*k+vec2(-dir.y,dir.x)*rad*sin(k*9.));}
 c/=11.;
 vec2 r=(g-sol)*vec2(S.x/S.y,1.); float w=wash*(.55+.45*exp(-dot(r,r)*2.2));
 vec3 l=vec3(1.,.955,.86);
 gl_FragColor=vec4(c.rgb*(1.-w)+l*w,c.a*(1.-w)+w);
}`;
