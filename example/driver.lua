-- Load explicitly in DriveLab. Speed is in km/h and dt in seconds.
return function(dt, car, input)
  input.gear = 99
  input.throttle = car.time < 0.5 and 0 or math.max(0, math.min(1,(30-car.speed)*0.14))
  if car.time >= 4 or car.broken > 0 then
    input.throttle = 0
    input.brake = 1
  end
  return input
end
