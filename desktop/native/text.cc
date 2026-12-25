#include <node_api.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

struct Image {
    uint8_t* pixels;
    int w,h;
    bool read(napi_env env,napi_value* args) {
        size_t len;
        void* ptr;
        if(napi_get_buffer_info(env,args[0],&ptr,&len)!=napi_ok ||
           napi_get_value_int32(env,args[1],&w)!=napi_ok ||
           napi_get_value_int32(env,args[2],&h)!=napi_ok ||
           w<1 || h<1 || w>16384 || h>16384 || len!=size_t(w)*h*4) return false;
        pixels=static_cast<uint8_t*>(ptr);
        return true;
    }
    int gray(int x,int y) const {
        auto p=pixels+4*(y*w+x);
        return (29*p[0]+150*p[1]+77*p[2])>>8;
    }
};
struct Hit {int x,y,w,h;double score;};

// Templates are stacked in equal-height strips on a white background.
// Sparse anchor rejection precedes a full binary Dice comparison.
static void scan(const Image& page,const Image& ref,int begin,int end,const std::vector<uint8_t>& ink,
                 int width,int height,std::vector<Hit>& hits) {
    int l=ref.w,r=-1,t=end,b=-1;
    for(int y=begin;y<end;y++)for(int x=0;x<ref.w;x++){
        if(ref.gray(x,y)>=158)continue;
        l=std::min(l,x);r=std::max(r,x);
        t=std::min(t,y);b=std::max(b,y);
    }
    int w=r-l+1,h=b-t+1;
    if(w<2||h<2||w>width||h>height||r>=ref.w-1)return;
    std::vector<int> offsets;
    for(int y=0;y<h;y++)for(int x=0;x<w;x++)
        if(ref.gray(l+x,t+y)<158)offsets.push_back(y*width+x);
    if(offsets.size()<8)return;
    // Reject flat backgrounds, including dark headers, before scoring.
    int light[4],dark[4],pairs=0;
    for(int y=0;y<h&&pairs<4;y++)for(int x=1;x<w&&pairs<4;x++){
        if(ref.gray(l+x,t+y)<120 && ref.gray(l+x-1,t+y)>200){
            dark[pairs]=y*width+x;
            light[pairs]=dark[pairs]-1;
            pairs++;
        }
    }
    int anchors[16];
    for(int i=0;i<16;i++)anchors[i]=offsets[i*offsets.size()/16];
    for(int y=0;y<=height-h;y++)for(int x=0;x<=width-w;x++){
        auto p=ink.data()+y*width+x;
        if(!p[anchors[0]]&&!p[anchors[8]]&&!p[anchors[15]])continue;
        if(pairs==4){
            bool edge=false;
            for(int i=0;i<4;i++)edge|=p[dark[i]]&&!p[light[i]];
            if(!edge)continue;
        }
        int n=0;
        for(int a:anchors)n+=p[a];
        if(n<11)continue;
        int overlap=0,total=0;
        for(int a:offsets)overlap+=p[a];
        if(overlap<0.78*offsets.size())continue;
        for(int j=0;j<h;j++)for(int i=0;i<w;i++)total+=p[j*width+i];
        double score=2.0*overlap/(total+offsets.size());
        if(score<0.88)continue;
        // A high line score can conceal a single substituted glyph.
        // Reject concentrated stroke differences within a small tile.
        bool mismatch=false;
        const int tile=std::max(4,h/3);
        for(int j=0;j<h&&!mismatch;j+=tile/2)for(int i=0;i<w&&!mismatch;i+=tile/2){
            int errors=0;
            for(int v=j;v<std::min(h,j+tile);v++)
                for(int u=i;u<std::min(w,i+tile);u++)
                    errors+=std::abs(page.gray(x+u,y+v)-ref.gray(l+u,t+v))>110;
            mismatch=errors*6>tile*tile;
        }
        if(mismatch)continue;
        Hit candidate{x,y,w,h,score};
        auto old=std::find_if(hits.begin(),hits.end(),[&](const Hit& v){
            return std::abs(x-v.x)<std::max(2,w/3)&&std::abs(y-v.y)<std::max(2,h/2);
        });
        if(old==hits.end())hits.push_back(candidate);
        else if(score>old->score)*old=candidate;
        if(hits.size()>=64)return;
    }
}

struct Job {
    Image page,ref;
    int strips;
    napi_ref buffers[2];
    napi_async_work work;
    napi_deferred deferred;
    std::vector<Hit> hits;
};
static void compute(napi_env,void* data){
    auto& job=*static_cast<Job*>(data);
    auto& page=job.page;
    auto& ref=job.ref;
    int strips=job.strips;
    std::vector<uint8_t> ink(page.w*page.h);
    for(int y=0;y<page.h;y++)for(int x=0;x<page.w;x++)
        ink[y*page.w+x]=page.gray(x,y)<158;
    auto& hits=job.hits;
    for(int i=0;i<strips&&hits.size()<64;i++)
        scan(page,ref,i*ref.h/strips,(i+1)*ref.h/strips,ink,page.w,page.h,hits);
}
static void complete(napi_env env,napi_status status,void* data){
    auto job=static_cast<Job*>(data);
    napi_value result;
    auto& hits=job->hits;
    napi_create_array(env,&result);
    unsigned index=0;
    for(auto hit:hits){
        napi_value row,val;
        napi_create_object(env,&row);
        auto set=[&](const char* key,double value){
            napi_create_double(env,value,&val);
            napi_set_named_property(env,row,key,val);
        };
        set("x",hit.x);set("y",hit.y);set("width",hit.w);set("height",hit.h);set("score",hit.score);
        napi_set_element(env,result,index++,row);
    }
    if(status==napi_ok)napi_resolve_deferred(env,job->deferred,result);
    else napi_reject_deferred(env,job->deferred,result);
    for(auto buffer:job->buffers)napi_delete_reference(env,buffer);
    napi_delete_async_work(env,job->work);
    delete job;
}
static napi_value locate(napi_env env,napi_callback_info info){
    size_t count=7;
    napi_value a[7],result;
    napi_get_cb_info(env,info,&count,a,nullptr,nullptr);
    Image page,ref;
    int strips;
    if(count!=7||!page.read(env,a)||!ref.read(env,a+3)||
       napi_get_value_int32(env,a[6],&strips)!=napi_ok||strips<1||strips>16||ref.h%strips){
        napi_throw_type_error(env,nullptr,"Invalid BGRA buffer or template dimensions");
        return nullptr;
    }
    auto job=new Job{};
    job->page=page;job->ref=ref;job->strips=strips;
    // Retain both buffers while the worker reads them. Never serialize pixels.
    napi_create_reference(env,a[0],1,&job->buffers[0]);
    napi_create_reference(env,a[3],1,&job->buffers[1]);
    napi_create_promise(env,&job->deferred,&result);
    napi_value name;
    napi_create_string_utf8(env,"glyph scan",NAPI_AUTO_LENGTH,&name);
    napi_create_async_work(env,nullptr,name,compute,complete,job,&job->work);
    if(napi_queue_async_work(env,job->work)!=napi_ok)complete(env,napi_generic_failure,job);
    return result;
}
NAPI_MODULE_INIT(){
    napi_value fn;
    napi_create_function(env,"locate",NAPI_AUTO_LENGTH,locate,nullptr,&fn);
    napi_set_named_property(env,exports,"locate",fn);
    return exports;
}
