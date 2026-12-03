package radio.android;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.*;

public final class PreparationService extends Service {
    private PowerManager.WakeLock wakeLock;

    @Override public int onStartCommand(Intent intent,int flags,int startId){
        String channel="chapter-preparation";
        NotificationManager manager=getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(channel,"Chapter preparation",NotificationManager.IMPORTANCE_LOW));
        Intent open=new Intent(this,Player.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        Notification note=new Notification.Builder(this,channel)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle("Preparing your chapter")
            .setContentText("Open Story Radio for progress or to cancel.")
            .setContentIntent(PendingIntent.getActivity(this,0,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT))
            .setOnlyAlertOnce(true).setOngoing(true).build();
        if(Build.VERSION.SDK_INT>=29){
            int type=Build.VERSION.SDK_INT>=35?ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING:ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
            startForeground(1,note,type);
        }else startForeground(1,note);
        if(wakeLock==null){
            wakeLock=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"StoryRadio:Preparation");
            wakeLock.acquire(6L*60*60*1000);
        }
        return START_NOT_STICKY;
    }
    @Override public void onTimeout(int startId,int type){stopSelf(startId);}
    @Override public void onTaskRemoved(Intent intent){stopSelf();}
    @Override public void onDestroy(){
        if(wakeLock!=null&&wakeLock.isHeld())wakeLock.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent){return null;}
}
