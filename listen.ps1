$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new([Globalization.CultureInfo]::GetCultureInfo('en-US'))
$engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
$audio=[IO.MemoryStream]::new($bytes)
$format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$engine.SetInputToAudioStream($audio,$format)
$phrases=@()
if ($null -ne ($match=$engine.Recognize())) { $phrases+=$match.Text }
[Console]::OutputEncoding=[Text.Encoding]::UTF8
[Console]::Write($phrases -join " ")
$engine.Dispose()
$audio.Dispose()
