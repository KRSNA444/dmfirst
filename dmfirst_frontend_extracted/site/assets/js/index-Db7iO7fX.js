import{a6 as k,u as b,o as g,h as B,H as M,A as P,a_ as x,_ as C,T as m,L as o,M as i,U as R,af as $,W as e,X as a,ai as f,aj as y}from"./index-D_N2fv-D.js";const w=k({__name:"index",setup(h,{expose:s}){s();const{t:l}=b(),t=g(),r=B([{title:l("betAmounts"),body:[]},{title:l("rewordPercent"),body:[]}]),d=async()=>{const c=await P(x());c&&c.data.map(p=>(r[0].body.push(p.lotteryAmount+""),r[1].body.push(p.exchange_Rate*1e3*100/1e3+"%"),p))};M(()=>{d()});function _(){t.back()}const n={$t:l,router:t,pointRule:r,getProductRules:d,onClick:_,toBet:()=>{sessionStorage.setItem("clickedGameType","lottery"),t.push({path:"/"})}};return Object.defineProperty(n,"__isScriptSetup",{enumerable:!1,value:!0}),n}}),A={class:"pointMall-rule__container content"},N={class:"pointMall-rule__container-pointRule"},S={class:"pointMall-rule__container-pointRule__title"},j={class:"pointMall-rule__container-pointRule__body"},I={class:"toBet"};function L(h,s,l,t,r,d){const _=m("NavBar"),v=m("van-icon");return o(),i("div",A,[R(_,{title:t.$t("pointsRule"),"left-arrow":"",onClickLeft:t.onClick},null,8,["title"]),$(` <div class="pointMall-rule__container-claimRule">
			<div class="pointMall-rule__container-claimRule__title">1.{{ $t('claimPoints') }}</div>
			<div class="pointMall-rule__container-claimRule__body">
				<div>{{ $t('descRules1') }}</div>
				<div>
					<p>{{ $t('inviteFriends') }}</p>
					<p>{{ $t('earnPoints') }}</p>
				</div>
				<div @click="router.push({ path: '/main/InvitationBonus' })">
					<span> {{ $t('toClaim') }} </span>
					<van-icon name="upgrade" />
				</div>
			</div>
		</div> `),e("div",N,[e("div",S,a(t.$t("bonusPoints")),1),e("div",j,[e("div",null,a(t.$t("descRules2")),1),e("div",null,[(o(!0),i(f,null,y(t.pointRule,(n,c)=>(o(),i("div",{key:c},[e("p",null,a(n.title),1),(o(!0),i(f,null,y(n.body,u=>(o(),i("li",{key:u},a(u),1))),128))]))),128))]),e("div",{onClick:s[0]||(s[0]=n=>t.toBet())},[e("span",I,a(t.$t("goBetting")),1),R(v,{name:"upgrade",color:"#D23838"})])])])])}const D=C(w,[["render",L],["__scopeId","data-v-26d63714"],["__file","/home/jenkins/agent/workspace/AR103-Pages-india-dmfirst/h5/src/views/activity/PointMall/Rules/index.vue"]]);export{D as default};
