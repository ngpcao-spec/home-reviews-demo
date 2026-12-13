import {useReviewCorpus} from '../lib/use-review-reads'
import {ReviewReadState} from './ReviewReadState'
import {useI18n} from '../i18n'
import {CustomerRatingSummary} from './CustomerRatingSummary'
export function RetainedCorpusInfo({establishmentId}:{establishmentId:string}){
 const {language}=useI18n(),fr=language==='fr'
 const {data,loading,retry}=useReviewCorpus(establishmentId)
 if (!data) return <ReviewReadState loading={loading} retry={retry}/>
 const {stats,textCount,firstAt,lastAt}=data
 const date=(s:string|null)=>s?new Date(s).toLocaleDateString(fr?'fr-FR':'vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—'
 return <section className="card"><p>{fr?'Les 150 derniers avis uniques, avec ou sans texte, sans limite d’ancienneté.':'150 đánh giá duy nhất mới nhất, có hoặc không có nội dung, không giới hạn thời gian.'}</p><p>{stats.total_reviews} {fr?'avis dont':'đánh giá, gồm'} {textCount} {fr?'commentaires textuels':'nội dung'} · {date(firstAt)} → {date(lastAt)}</p><CustomerRatingSummary stats={stats}/><small>{fr?'Notes et statistiques sur ce corpus uniquement. Une note par rubrique compte seulement si elle est renseignée. JEV analyse uniquement les commentaires.':'Điểm và thống kê chỉ theo bộ đánh giá này. Điểm nhóm chỉ tính khi được cung cấp. JEV chỉ phân tích nội dung.'}</small></section>
}
