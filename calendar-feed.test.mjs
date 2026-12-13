import test from 'node:test'
import assert from 'node:assert/strict'
import {parseCalendar} from './calendar-feed.mjs'

process.env.TZ='America/Chicago'
function read(...events){
 const body=events.map(s=>'BEGIN:VEVENT\n'+s+'\nEND:VEVENT').join('\n')
 return parseCalendar('BEGIN:VCALENDAR\nVERSION:2.0\n'+body+'\nEND:VCALENDAR',new Date('2027-01-08T12:00:00Z'))
}
test('includes exact endpoints and excludes dates beyond them',()=>{
 // Arrange
 const dates=['20270101T115959','20270101T120000','20270410T120000','20270410T120001']
 const entries=[...dates.map(t=>'UID:'+t+'\nDTSTART:'+t+'Z\nSUMMARY:'+t)]
 // Act
 const result=read(...entries).map(e=>e.name)
 // Assert
 assert.deepEqual(result,dates.slice(1,3))
})
test('all-day events remain local and unnamed entries are Busy',()=>{
 // Arrange
 const entries=['UID:a\nDTSTART;VALUE=DATE:20270110']
 // Act
 const result=read(...entries)
 // Assert
 assert.deepEqual(result,[{day:'2027-01-10',time:'',name:'Busy',remote:true}])
})
test('cancellations and exclusions stay off the board',()=>{
 // Arrange
 const entries=['UID:c\nDTSTART:20270111T140000Z\nSTATUS:CANCELLED',
  'UID:r\nDTSTART:20270111T140000Z\nRRULE:FREQ=DAILY;COUNT=3\nEXDATE:20270112T140000Z']
 // Act
 const result=read(...entries).map(e=>e.day)
 // Assert
 assert.deepEqual(result,['2027-01-11','2027-01-13'])
})
test('a moved occurrence outside the window does not hide later dates',()=>{
 // Arrange
 const entries=['UID:s\nDTSTART:20270111T140000Z\nRRULE:FREQ=DAILY;COUNT=3',
 'UID:s\nRECURRENCE-ID:20270112T140000Z\nDTSTART:20270601T140000Z']
 // Act
 const result=read(...entries).map(e=>e.day)
 // Assert
 assert.deepEqual(result,['2027-01-11','2027-01-13'])
})
test('UTC recurring times follow Chicago daylight saving time',()=>{
 // Arrange
 const entries=['UID:d\nDTSTART:20270313T140000Z\nRRULE:FREQ=DAILY;COUNT=2']
 // Act
 const result=read(...entries).map(e=>e.time)
 // Assert
 assert.deepEqual(result,['08:00','09:00'])
})
